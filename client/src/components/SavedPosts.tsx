"use client";

import Link from "next/link";

import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { motion, AnimatePresence } from "motion/react";
import { Bookmark, BookmarkX } from "lucide-react";
import { useBookmarksStore } from "../store/bookmarksStore";
import { BLOG_POSTS, type BlogPost } from "../data/blogPosts";

// Re-use PostCard and ArticleView from Blog.tsx via a local inline approach
// to avoid circular imports Ð²Ð‚â€ we duplicate the minimal card+article shell here
// using the same styles from Blog.module.scss.
import styles from "./Blog.module.scss";
import { Badge } from "./ui/Badge";
import {
  Clock, Calendar, Tag, ArrowRight, ArrowLeft,
  BookmarkCheck,
} from "lucide-react";
import { type BlogCategory } from "../data/blogPosts";
import { withMessages } from "@/i18n/withMessages";
import { localizeBlogPost } from "@/i18n/publicContent";
import { BROWSER_LOCALE_TAGS, normalizeAppLocale } from "@/i18n/locales";

// Ð²â€Ð‚Ð²â€Ð‚ helpers (same as Blog.tsx) Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚

function formatDate(iso: string, locale: string) {
  return new Date(iso).toLocaleDateString(locale, {
    day: "numeric", month: "long", year: "numeric",
  });
}

function getInitials(name: string) {
  return name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
}

function categoryTone(cat: BlogCategory) {
  const map: Record<BlogCategory, "brand" | "success" | "warning" | "neutral" | "info"> = {
    routes: "brand", nature: "success", food: "warning",
    history: "neutral", culture: "info", tips: "success",
  };
  return map[cat];
}

// Ð²â€Ð‚Ð²â€Ð‚ SavedPosts Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚Ð²â€Ð‚

function SavedPostsView() {
  const { t, i18n } = useTranslation();
  const locale = normalizeAppLocale(i18n.language);
  const localeTag = BROWSER_LOCALE_TAGS[locale];
  const { savedIds, toggleSave, isSaved } = useBookmarksStore();
  const [remotePosts, setRemotePosts] = useState<BlogPost[]>([]);
  const [openPost, setOpenPost] = useState<BlogPost | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/blog/posts", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => { if (alive && Array.isArray(data.posts)) setRemotePosts(data.posts); })
      .catch(() => { if (alive) setRemotePosts([]); });
    return () => { alive = false; };
  }, []);

  const allPosts = useMemo(
    () => [
      ...remotePosts,
      ...BLOG_POSTS.map((post) => localizeBlogPost(post, locale)),
    ],
    [remotePosts, locale],
  );

  const savedPosts = useMemo(
    () => allPosts.filter((p) => savedIds.includes(p.id)),
    [allPosts, savedIds]
  );

  // Ð²â€Ð‚Ð²â€Ð‚ Article view Ð²â€Ð‚Ð²â€Ð‚
  if (openPost) {
    const saved = isSaved(openPost.id);
    return (
      <AnimatePresence mode="wait">
        <motion.div
          key={openPost.id}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          className={styles.article}
        >
          <div className={styles.articleNav}>
            <button type="button" className={styles.backBtn} onClick={() => setOpenPost(null)}>
              <ArrowLeft size={16} aria-hidden="true" /> {t("savedPosts.back")}
            </button>
            <button
              type="button"
              className={styles.articleBookmarkBtn}
              aria-pressed={saved}
              onClick={() => toggleSave(openPost.id)}
            >
              {saved
                ? <BookmarkCheck size={18} aria-hidden="true" />
                : <Bookmark size={18} aria-hidden="true" />}
              <span>{saved ? t("savedPosts.saved") : t("savedPosts.save")}</span>
            </button>
          </div>

          <div className={styles.articleHero}>
            <img
              src={openPost.coverImage}
              alt={openPost.title}
              onError={(e) => {
                (e.target as HTMLImageElement).src =
                  "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=800&q=80";
              }}
            />
            <div className={styles.articleHeroOverlay} aria-hidden="true" />
            <div className={styles.articleHeroContent}>
              <Badge tone={categoryTone(openPost.category)} size="md">
                {t(`blog.categories.${openPost.category}`)}
              </Badge>
              <h1 className={styles.articleTitle}>{openPost.title}</h1>
              <div className={styles.articleHeroMeta}>
                <span className={styles.articleAuthorName}>{openPost.author.name}</span>
                <span className={styles.articleMetaDot} aria-hidden="true">Â·</span>
                <span className={styles.articleMetaItem}>
                  <Calendar size={13} aria-hidden="true" /> {formatDate(openPost.publishedAt, localeTag)}
                </span>
                <span className={styles.articleMetaDot} aria-hidden="true">Â·</span>
                <span className={styles.articleMetaItem}>
                  <Clock size={13} aria-hidden="true" /> {t("blog.readingTime", { n: openPost.readingTime })}
                </span>
              </div>
            </div>
          </div>

          <div className={styles.articleLayout}>
            <div className={styles.articleBody}>
              <p className={styles.articleLead}>{openPost.excerpt}</p>
              <div className={styles.articleTags}>
                {openPost.tags.map((tag) => (
                  <span key={tag} className={styles.tag}>
                    <Tag size={10} aria-hidden="true" /> {tag}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    );
  }

  // Ð²â€Ð‚Ð²â€Ð‚ List view Ð²â€Ð‚Ð²â€Ð‚
  return (
    <div className={styles.blog}>
      <header className={styles.pageHeader}>
        <div className={styles.pageHeaderIcon} aria-hidden="true">
          <Bookmark size={22} />
        </div>
        <div>
          <h1 className={styles.pageTitle}>{t("savedPosts.title")}</h1>
          <p className={styles.pageSubtitle}>{t("savedPosts.subtitle")}</p>
        </div>
      </header>

      <AnimatePresence mode="popLayout">
        {savedPosts.length > 0 ? (
          <motion.div layout className={styles.grid}>
            {savedPosts.map((post) => {
              const saved = isSaved(post.id);
              return (
                <motion.article
                  key={post.id}
                  layout
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.97 }}
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className={styles.card}
                  tabIndex={0}
                  aria-label={post.title}
                  onClick={() => setOpenPost(post)}
                  onKeyDown={(e) => e.key === "Enter" && setOpenPost(post)}
                >
                  <div className={styles.cardImage}>
                    <img
                      src={post.coverImage}
                      alt={post.title}
                      loading="lazy"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src =
                          "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=800&q=80";
                      }}
                    />
                    <div className={styles.cardImageOverlay} aria-hidden="true" />
                    <Badge tone={categoryTone(post.category)} size="sm" className={styles.cardCategory}>
                      {t(`blog.categories.${post.category}`)}
                    </Badge>
                  </div>

                  <div className={styles.cardBody}>
                    <h3 className={styles.cardTitle}>{post.title}</h3>
                    <p className={styles.cardExcerpt}>{post.excerpt}</p>

                    <div className={styles.cardMeta}>
                      <div className={styles.cardAuthor}>
                        <span className={styles.authorAvatar} aria-hidden="true">
                          {getInitials(post.author.name)}
                        </span>
                        <span className={styles.cardAuthorName}>{post.author.name}</span>
                      </div>
                      <div className={styles.cardStats}>
                        <span className={styles.cardStat}>
                          <Calendar size={12} aria-hidden="true" />
                          {formatDate(post.publishedAt, localeTag)}
                        </span>
                        <span className={styles.cardStat}>
                          <Clock size={12} aria-hidden="true" />
                          {t("blog.readingTime", { n: post.readingTime })}
                        </span>
                      </div>
                    </div>

                    <div className={styles.cardFooter}>
                      <div className={styles.cardTags}>
                        {post.tags.slice(0, 2).map((tag) => (
                          <span key={tag} className={styles.tag}>
                            <Tag size={10} aria-hidden="true" /> {tag}
                          </span>
                        ))}
                      </div>
                      <div className={styles.cardActions}>
                        <button
                          type="button"
                          className={styles.bookmarkBtn}
                          aria-label={t("savedPosts.remove")}
                          aria-pressed={saved}
                          onClick={(e) => { e.stopPropagation(); toggleSave(post.id); }}
                        >
                          <BookmarkCheck size={16} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className={styles.readMore}
                          onClick={(event) => {
                            event.stopPropagation();
                            setOpenPost(post);
                          }}
                        >
                          {t("blog.readMore")} <ArrowRight size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                </motion.article>
              );
            })}
          </motion.div>
        ) : (
          <motion.div
            key="empty"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className={styles.empty}
            role="status"
            aria-live="polite"
          >
            <BookmarkX size={36} className={styles.emptyIcon} aria-hidden="true" />
            <p className={styles.emptyTitle}>{t("savedPosts.emptyTitle")}</p>
            <p className={styles.emptyHint}>
              {t("savedPosts.emptyHintBefore")} <Bookmark size={13} style={{ display: "inline", verticalAlign: "middle" }} /> {t("savedPosts.emptyHintAfter")}
            </p>
            <Link href="/dashboard/blog" className={styles.emptyReset}>
              {t("savedPosts.goToBlog")}
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export const SavedPosts = withMessages("articles", SavedPostsView);
