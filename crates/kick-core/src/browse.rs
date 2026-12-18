//! Browsing: live streams, categories, search.

use serde_json::Value;

use crate::channel::check_segment;
use crate::client::Kick;
use crate::error::{ApiError, Result};
use crate::http::{KICK, SEARCH, WEB};
use crate::parse::*;
use crate::types::*;

const LIVESTREAMS_PAGE: u32 = 24;
/// Filters run on our side, so a category is read in the largest pages Kick accepts.
const CATEGORY_PAGE: u32 = 100;
const TOP_CATEGORIES: u32 = 48;

impl Kick {
    /// Live streams by viewers, optionally in one category (slug) and any of the
    /// comma-separated languages (ISO 639-1).
    pub async fn livestreams(&self, category: Option<&str>, language: Option<&str>, cursor: Option<&str>) -> Result<Page<LiveCard>> {
        let in_category = category.is_some_and(|s| !s.trim().is_empty());
        let limit = if in_category { CATEGORY_PAGE } else { LIVESTREAMS_PAGE };
        let mut query = vec![("limit", limit.to_string()), ("sort", "viewer_count_desc".to_owned())];
        if let Some(slug) = category.map(str::trim).filter(|s| !s.is_empty()) {
            query.push(("category_id", self.category_id(slug).await?.to_string()));
        }
        for language in language.unwrap_or_default().split(',').map(str::trim).filter(|s| !s.is_empty()).take(12) {
            if language.len() > 8 || !language.bytes().all(|b| b.is_ascii_alphabetic() || b == b'-') {
                return Err(ApiError::invalid("invalid language"));
            }
            query.push(("language", language.to_ascii_lowercase()));
        }
        if let Some(cursor) = cursor.map(str::trim).filter(|s| !s.is_empty()) {
            query.push(("after", cursor.to_owned()));
        }
        let v = self.http.get(&format!("{WEB}/api/v1/livestreams"), &query, None).await?;
        Ok(map_livestreams(&v))
    }

    /// The most watched categories, by viewers.
    pub async fn categories_top(&self) -> Result<Vec<Category>> {
        let query = [("limit", TOP_CATEGORIES.to_string()), ("page", "1".to_owned())];
        let v = self.http.get(&format!("{KICK}/api/v1/subcategories"), &query, None).await?;
        let categories = map_categories(&v);
        self.remember_categories(&categories);
        Ok(categories)
    }

    pub async fn search(&self, query: &str) -> Result<SearchResult> {
        let query = query.trim();
        if query.is_empty() || query.chars().count() > 100 {
            return Err(ApiError::invalid("search needs 1 to 100 characters"));
        }
        let v = self.http.get(&format!("{SEARCH}/api/v1/search/enriched"), &[("query", query.to_owned())], None).await?;
        Ok(map_search(&v))
    }

    async fn category_id(&self, slug: &str) -> Result<u64> {
        let slug = check_segment("category", slug)?;
        let key = slug.to_ascii_lowercase();
        if let Some(id) = self.category_ids.lock().unwrap_or_else(|e| e.into_inner()).get(&key) {
            return Ok(*id);
        }
        let v = self.http.get(&format!("{KICK}/api/v1/subcategories/{slug}"), &[], None).await?;
        let id = u64_at(&v, "/id").ok_or_else(|| ApiError::not_found("category not found"))?;
        self.category_ids.lock().unwrap_or_else(|e| e.into_inner()).insert(key, id);
        Ok(id)
    }

    fn remember_categories(&self, categories: &[Category]) {
        let mut ids = self.category_ids.lock().unwrap_or_else(|e| e.into_inner());
        for c in categories {
            ids.insert(c.slug.to_ascii_lowercase(), c.id);
        }
    }
}

pub(crate) fn map_livestreams(v: &Value) -> Page<LiveCard> {
    let items: Vec<LiveCard> = at(v, "/data/livestreams")
        .as_array()
        .map(|items| {
            items
                .iter()
                .filter_map(|s| {
                    Some(LiveCard {
                        slug: str_at(s, "/channel/slug")?,
                        name: str_at(s, "/channel/username").or_else(|| str_at(s, "/channel/slug"))?,
                        avatar: image_at(s, "/channel/profile_pic").or_else(|| image_at(s, "/channel/profile_picture")),
                        title: str_at(s, "/title").unwrap_or_default(),
                        category: category_ref_of(at(s, "/category")),
                        language: str_at(s, "/language"),
                        viewers: u64_at(s, "/viewer_count").unwrap_or(0),
                        viewers_hidden: at(s, "/show_view_count").as_bool() == Some(false),
                        mature: bool_at(s, "/is_mature"),
                        started_at: time_at(s, "/start_time")?,
                        thumbnail: image_at(s, "/thumbnail"),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    let next_cursor = if items.is_empty() { None } else { str_at(v, "/data/pagination/next_cursor") };
    Page { items, next_cursor }
}

pub(crate) fn map_categories(v: &Value) -> Vec<Category> {
    let list = if v.is_array() { v } else { at(v, "/data") };
    let mut categories: Vec<Category> =
        list.as_array().map(|items| items.iter().filter_map(category_of).collect()).unwrap_or_default();
    categories.sort_by_key(|c| std::cmp::Reverse(c.viewers));
    categories
}

pub(crate) fn map_search(v: &Value) -> SearchResult {
    let channels = at(v, "/data/channels")
        .as_array()
        .map(|items| {
            items
                .iter()
                .filter_map(|c| {
                    let slug = str_at(c, "/slug")?;
                    Some(SearchChannel {
                        name: str_at(c, "/username").unwrap_or_else(|| slug.clone()),
                        slug,
                        avatar: image_at(c, "/profile_picture"),
                        followers: u64_at(c, "/follower_count").or_else(|| u64_at(c, "/followers_count")).unwrap_or(0),
                        verified: verified_of(at(c, "/is_verified")),
                        is_live: bool_at(c, "/is_live"),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    let categories =
        at(v, "/data/categories").as_array().map(|items| items.iter().filter_map(category_of).collect()).unwrap_or_default();
    SearchResult { channels, categories }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture(name: &str) -> Value {
        let path = format!("{}/tests/fixtures/{name}.json", env!("CARGO_MANIFEST_DIR"));
        serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
    }

    #[test]
    fn livestreams_from_recording() {
        let page = map_livestreams(&fixture("livestreams"));
        assert_eq!(page.items.len(), 6);
        assert!(page.next_cursor.is_some());
        assert!(page.items.windows(2).all(|w| w[0].viewers >= w[1].viewers));
        let card = &page.items[0];
        assert!(!card.slug.is_empty() && !card.name.is_empty());
        assert!(card.started_at.ends_with('Z'));
        assert!(card.thumbnail.as_deref().unwrap().starts_with("https://web.kick.com/"));
        assert!(card.category.as_ref().unwrap().id > 0);
        assert_eq!(card.language.as_deref().map(str::len), Some(2));
    }

    #[test]
    fn categories_from_recording() {
        let categories = map_categories(&fixture("subcategories"));
        assert_eq!(categories.len(), 8);
        assert_eq!(categories[0].slug, "just-chatting");
        assert!(categories.windows(2).all(|w| w[0].viewers >= w[1].viewers));
        assert!(categories.iter().all(|c| c.viewers.is_some() && c.tags.is_some()));
        assert!(categories[0].thumbnail.as_deref().unwrap().starts_with("https://files.kick.com/"));
    }

    #[test]
    fn search_from_recording() {
        let result = map_search(&fixture("search"));
        assert!(!result.channels.is_empty());
        assert!(!result.categories.is_empty());
        assert_eq!(result.categories[0].slug, "fortnite");
        assert!(result.categories[0].viewers.is_some());
        assert!(result.channels.iter().any(|c| c.followers > 0));
    }
}
