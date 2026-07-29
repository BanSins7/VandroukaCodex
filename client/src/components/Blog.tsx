"use client";

import { FormEvent, useEffect, useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { motion, AnimatePresence } from "motion/react";
import {
  BookOpen, Clock, Calendar, Search, ArrowRight,
  ArrowLeft, Tag, User, TrendingUp,
  PenLine, Send, ShieldCheck, Plus, Bookmark, BookmarkCheck,
} from "lucide-react";
import { Badge } from "./ui/Badge";
import { Input, Select, Textarea } from "./ui/Input";
import { Modal } from "./ui/Modal";
import { useAuthStore } from "../store/authStore";
import { useBookmarksStore } from "../store/bookmarksStore";
import { getAccessToken, tryRefreshTokens } from "../lib/apiClient";
import { showToast } from "../lib/toast";
import {
  CATEGORY_LABELS,
  type BlogCategory, type BlogPost,
} from "../data/blogPosts";
import { BROWSER_LOCALE_TAGS, normalizeAppLocale } from "@/i18n/locales";
import styles from "./Blog.module.scss";

// ── helpers ──────────────────────────────────────────────────────────────────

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

// ── markdown-like renderer (h2, p, lists) ────────────────────────────────────

function renderContent(md: string) {
  const blocks = md.trim().split(/\n\n+/);
  return blocks.map((block, i) => {
    if (block.startsWith("## ")) {
      return <h2 key={i} className={styles.articleH2}>{block.slice(3)}</h2>;
    }
    if (block.startsWith("- ")) {
      const items = block.split("\n").filter((l) => l.startsWith("- "));
      return (
        <ul key={i} className={styles.articleList}>
          {items.map((item, j) => <li key={j}>{item.slice(2)}</li>)}
        </ul>
      );
    }
    return <p key={i} className={styles.articleP}>{block}</p>;
  });
}

// ── AuthorAvatar ─────────────────────────────────────────────────────────────

function AuthorAvatar({ name }: { name: string }) {
  return (
    <span className={styles.authorAvatar} aria-hidden="true">
      {getInitials(name)}
    </span>
  );
}

// ── PostCard ─────────────────────────────────────────────────────────────────

interface PostCardProps {
  post: BlogPost;
  featured?: boolean;
  onOpen: (post: BlogPost) => void;
}

function PostCard({ post, featured, onOpen }: PostCardProps) {
  const { t, i18n } = useTranslation();
  const localeTag = BROWSER_LOCALE_TAGS[normalizeAppLocale(i18n.language)];
  const { isSaved, toggleSave } = useBookmarksStore();
  const saved = isSaved(post.id);
  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className={`${styles.card} ${featured ? styles.cardFeatured : ""}`}
      tabIndex={0}
      aria-label={post.title}
      onClick={() => onOpen(post)}
      onKeyDown={(e) => e.key === "Enter" && onOpen(post)}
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
            <AuthorAvatar name={post.author.name} />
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
              aria-label={saved ? t("savedPosts.remove") : t("savedPosts.save")}
              aria-pressed={saved}
              onClick={(e) => { e.stopPropagation(); toggleSave(post.id); }}
            >
              {saved
                ? <BookmarkCheck size={16} aria-hidden="true" />
                : <Bookmark size={16} aria-hidden="true" />}
            </button>
            <button type="button" className={styles.readMore} aria-label={`${t("blog.readMore")}: ${post.title}`}>
              {t("blog.readMore")} <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </motion.article>
  );
}

// ── ArticleView ──────────────────────────────────────────────────────────────

function ArticleView({ post, onBack, related }: { post: BlogPost; onBack: () => void; related: BlogPost[] }) {
  const { t, i18n } = useTranslation();
  const localeTag = BROWSER_LOCALE_TAGS[normalizeAppLocale(i18n.language)];
  const { isSaved, toggleSave } = useBookmarksStore();
  const saved = isSaved(post.id);
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      className={styles.article}
    >
      {/* Back + Bookmark */}
      <div className={styles.articleNav}>
        <button type="button" className={styles.backBtn} onClick={onBack}>
          <ArrowLeft size={16} aria-hidden="true" /> {t("blog.backToBlog")}
        </button>
        <button
          type="button"
          className={styles.articleBookmarkBtn}
          aria-label={saved ? t("savedPosts.remove") : t("savedPosts.save")}
          aria-pressed={saved}
          onClick={() => toggleSave(post.id)}
        >
          {saved
            ? <BookmarkCheck size={18} aria-hidden="true" />
            : <Bookmark size={18} aria-hidden="true" />}
          <span>{saved ? t("savedPosts.saved") : t("savedPosts.save")}</span>
        </button>
      </div>

      {/* Hero image */}
      <div className={styles.articleHero}>
        <img
          src={post.coverImage}
          alt={post.title}
          onError={(e) => {
            (e.target as HTMLImageElement).src =
              "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=800&q=80";
          }}
        />
        <div className={styles.articleHeroOverlay} aria-hidden="true" />
        <div className={styles.articleHeroContent}>
          <Badge tone={categoryTone(post.category)} size="md">
            {t(`blog.categories.${post.category}`)}
          </Badge>
          <h1 className={styles.articleTitle}>{post.title}</h1>
          <div className={styles.articleHeroMeta}>
            <AuthorAvatar name={post.author.name} />
            <span className={styles.articleAuthorName}>{post.author.name}</span>
            <span className={styles.articleMetaDot} aria-hidden="true">·</span>
            <span className={styles.articleMetaItem}>
              <Calendar size={13} aria-hidden="true" /> {formatDate(post.publishedAt, localeTag)}
            </span>
            <span className={styles.articleMetaDot} aria-hidden="true">·</span>
            <span className={styles.articleMetaItem}>
              <Clock size={13} aria-hidden="true" /> {t("blog.readingTimeFull", { n: post.readingTime })}
            </span>
          </div>
        </div>
      </div>

      {/* Body */}
      <div className={styles.articleLayout}>
        <div className={styles.articleBody}>
          <p className={styles.articleLead}>{post.excerpt}</p>
          <div className={styles.articleContent}>
            {renderContent(post.content)}
          </div>

          {/* Tags */}
          <div className={styles.articleTags}>
            {post.tags.map((tag) => (
              <span key={tag} className={styles.tag}>
                <Tag size={10} aria-hidden="true" /> {tag}
              </span>
            ))}
          </div>
        </div>

        {/* Sidebar */}
        <aside className={styles.articleSidebar}>
          <div className={styles.sidebarCard}>
            <div className={styles.sidebarAuthorAvatar}>
              {getInitials(post.author.name)}
            </div>
            <div className={styles.sidebarAuthorName}>{post.author.name}</div>
            <div className={styles.sidebarAuthorRole}>{post.author.role}</div>
          </div>

          {related.length > 0 && (
            <div className={styles.sidebarRelated}>
              <div className={styles.sidebarLabel}>{t("blog.readAlso")}</div>
              {related.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className={styles.relatedItem}
                  onClick={onBack}
                >
                  <img
                    src={r.coverImage}
                    alt={r.title}
                    className={styles.relatedImg}
                    onError={(e) => {
                      (e.target as HTMLImageElement).src =
                        "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=400&q=60";
                    }}
                  />
                  <span className={styles.relatedTitle}>{r.title}</span>
                </button>
              ))}
            </div>
          )}
        </aside>
      </div>
    </motion.div>
  );
}

// ── Blog (main export) ───────────────────────────────────────────────────────

const ALL = "all" as const;
const PAGE_SIZE = 10;
type Filter = typeof ALL | BlogCategory;

export function Blog() {
  const { t } = useTranslation();
  const { user, isAuthenticated, isGuest } = useAuthStore();
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState<Filter>(ALL);
  const [openPost, setOpenPost] = useState<BlogPost | null>(null);
  const [page, setPage] = useState(1);
  const [remotePosts, setRemotePosts] = useState<BlogPost[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [draft, setDraft] = useState({
    title: "",
    excerpt: "",
    category: "tips" as BlogCategory,
    coverImage: "",
    tags: "",
    content: "",
  });

  const categories: Array<{ value: Filter; label: string }> = [
    { value: ALL, label: t("blog.allFilter") },
    ...Object.keys(CATEGORY_LABELS).map((value) => ({
      value: value as BlogCategory,
      label: t(`blog.categories.${value}`),
    })),
  ];

  const allPosts = useMemo(() => remotePosts, [remotePosts]);

  useEffect(() => {
    let alive = true;
    fetch("/api/blog/posts", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (alive && Array.isArray(data.posts)) setRemotePosts(data.posts);
      })
      .catch(() => {
        if (alive) setRemotePosts([]);
      });
    return () => { alive = false; };
  }, []);

  const featured = useMemo(() => allPosts.filter((p) => p.featured), [allPosts]);

  const filtered = useMemo(() => {
    let posts = allPosts;
    if (activeCategory !== ALL) posts = posts.filter((p) => p.category === activeCategory);
    if (search.trim()) {
      const q = search.toLowerCase();
      posts = posts.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.excerpt.toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q))
      );
    }
    return posts;
  }, [activeCategory, allPosts, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Reset to page 1 when filters change
  useEffect(() => { setPage(1); }, [activeCategory, search]);

  const related = useMemo(() => {
    if (!openPost) return [];
    return allPosts.filter((p) => p.id !== openPost.id && p.category === openPost.category).slice(0, 3);
  }, [allPosts, openPost]);

  const showFeatured = activeCategory === ALL && !search.trim();

  async function handleSubmitPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!isAuthenticated || isGuest || !user) {
      showToast.error(t("blogExtra.loginRequired"));
      return;
    }

    if (draft.title.trim().length < 8 || draft.excerpt.trim().length < 24 || draft.content.trim().length < 160) {
      showToast.error(t("blogExtra.fillRequired"));
      return;
    }

    setIsSubmitting(true);
    try {
      let token = getAccessToken();
      if (!token) {
        await tryRefreshTokens();
        token = getAccessToken();
      }

      const res = await fetch("/api/blog/posts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          ...draft,
          tags: draft.tags.split(",").map((tag) => tag.trim()).filter(Boolean),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t("blogExtra.submitFailed"));

      showToast.success(t("blogExtra.submitted"));
      setDraft({
        title: "",
        excerpt: "",
        category: "tips",
        coverImage: "",
        tags: "",
        content: "",
      });
      setSubmitOpen(false);
    } catch (error) {
      showToast.error((error as Error).message);
    } finally {
      setIsSubmitting(false);
    }
  }

  // ── Article view ──
  if (openPost) {
    return (
      <AnimatePresence mode="wait">
        <ArticleView
          key={openPost.id}
          post={openPost}
          onBack={() => setOpenPost(null)}
          related={related}
        />
      </AnimatePresence>
    );
  }

  // ── List view ──
  return (
    <div className={styles.blog}>
      <header className={styles.pageHeader}>
        <div className={styles.pageHeaderIcon} aria-hidden="true">
          <BookOpen size={22} />
        </div>
        <div>
          <h1 className={styles.pageTitle}>{t("blog.title")}</h1>
          <p className={styles.pageSubtitle}>{t("blog.subtitle")}</p>
        </div>
      </header>

      <Modal
        open={submitOpen}
        onClose={() => setSubmitOpen(false)}
        title={
          <div className={styles.modalTitleRow}>
            <div className={styles.submitIcon} aria-hidden="true">
              <PenLine size={18} />
            </div>
            <div>
              <div className={styles.submitTitle}>{t("blogExtra.modalTitle")}</div>
              <div className={styles.submitText}>
                {t("blogExtra.modalSub")}
              </div>
            </div>
            <Badge tone="info" size="sm" className={styles.submitBadge}>
              <ShieldCheck size={12} aria-hidden="true" /> {t("blogExtra.moderation")}
            </Badge>
          </div>
        }
        size="lg"
      >
        <form className={styles.submitForm} onSubmit={handleSubmitPost}>
          <div className={styles.submitGrid}>
            <Input
              value={draft.title}
              onChange={(e) => setDraft((state) => ({ ...state, title: e.target.value }))}
              label={t("blogExtra.titleLabel")}
              placeholder={t("blogExtra.titlePlaceholder")}
              disabled={isSubmitting}
            />
            <Select
              value={draft.category}
              onChange={(e) => setDraft((state) => ({ ...state, category: e.target.value as BlogCategory }))}
              label={t("blogExtra.categoryLabel")}
              disabled={isSubmitting}
            >
              {Object.keys(CATEGORY_LABELS).map((value) => (
                <option key={value} value={value}>{t(`blog.categories.${value}`)}</option>
              ))}
            </Select>
          </div>
          <Textarea
            value={draft.excerpt}
            onChange={(e) => setDraft((state) => ({ ...state, excerpt: e.target.value }))}
            label={t("blogExtra.excerptLabel")}
            placeholder={t("blogExtra.excerptPlaceholder")}
            rows={3}
            disabled={isSubmitting}
          />
          <div className={styles.submitGrid}>
            <Input
              value={draft.coverImage}
              onChange={(e) => setDraft((state) => ({ ...state, coverImage: e.target.value }))}
              label={t("blogExtra.coverUrlLabel")}
              placeholder={t("blogExtra.coverUrlPlaceholder")}
              disabled={isSubmitting}
            />
            <Input
              value={draft.tags}
              onChange={(e) => setDraft((state) => ({ ...state, tags: e.target.value }))}
              label={t("blogExtra.tagsLabel")}
              placeholder={t("blogExtra.tagsPlaceholder")}
              disabled={isSubmitting}
            />
          </div>
          <Textarea
            value={draft.content}
            onChange={(e) => setDraft((state) => ({ ...state, content: e.target.value }))}
            label={t("blogExtra.contentLabel")}
            placeholder={t("blogExtra.contentPlaceholder")}
            rows={8}
            disabled={isSubmitting}
          />
          <div className={styles.submitFooter}>
            <span className={styles.submitHint}>
              {isAuthenticated && !isGuest
                ? t("blogExtra.authorLine", { author: user?.name || user?.email })
                : t("blogExtra.loginToSubmit")}
            </span>
            <button type="submit" className={styles.submitButton} disabled={isSubmitting}>
              {isSubmitting ? t("blogExtra.submitting") : t("blogExtra.submitForReview")}
              <Send size={14} aria-hidden="true" />
            </button>
          </div>
        </form>
      </Modal>

      <AnimatePresence>
        {showFeatured && featured.length > 0 && (
          <motion.section
            key="featured"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            aria-label={t("blog.featured")}
          >
            <div className={styles.sectionLabel}>
              <TrendingUp size={14} aria-hidden="true" /> {t("blog.featured")}
            </div>
            <div className={styles.featuredGrid}>
              {featured.map((post) => (
                <PostCard key={post.id} post={post} featured onOpen={setOpenPost} />
              ))}
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      <div className={styles.controls}>
        <div className={styles.searchWrap}>
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("blog.searchPlaceholder")}
            prefix={<Search size={15} />}
            aria-label={t("blog.searchLabel")}
          />
        </div>
        <nav className={styles.categoryNav} aria-label={t("blog.filterLabel")}>
          {categories.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              className={`${styles.categoryBtn} ${activeCategory === value ? styles.categoryBtnActive : ""}`}
              onClick={() => setActiveCategory(value)}
              aria-pressed={activeCategory === value}
            >
              {label}
            </button>
          ))}
        </nav>
      </div>

      <section aria-label={t("blog.allArticles")}>
        <div className={styles.sectionLabel}>
          {activeCategory === ALL && !search
            ? t("blog.allArticles")
            : t("blog.found", { count: filtered.length })}
        </div>

        <AnimatePresence mode="popLayout">
          {filtered.length > 0 ? (
            <motion.div layout className={styles.grid}>
              {paginated.map((post) => (
                <PostCard key={post.id} post={post} onOpen={setOpenPost} />
              ))}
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
              <Search size={32} className={styles.emptyIcon} aria-hidden="true" />
              <p className={styles.emptyTitle}>{t("blog.emptyTitle")}</p>
              <p className={styles.emptyHint}>{t("blog.emptyHint")}</p>
              <button
                type="button"
                className={styles.emptyReset}
                onClick={() => { setSearch(""); setActiveCategory(ALL); }}
              >
                {t("blog.resetFilters")}
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {totalPages > 1 && (
          <div className={styles.pagination} role="navigation" aria-label={t("blogExtra.pagination")}>
            <button
              type="button"
              className={styles.paginationBtn}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              aria-label={t("common.previous")}
            >
              <ArrowLeft size={14} aria-hidden="true" /> {t("common.back")}
            </button>
            <span className={styles.paginationInfo}>{page} / {totalPages}</span>
            <button
              type="button"
              className={styles.paginationBtn}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              aria-label={t("common.next")}
            >
              {t("common.next")} <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
        )}
      </section>

      <div className={styles.writePrompt}>
        <button
          type="button"
          className={styles.writePromptButton}
          onClick={() => setSubmitOpen(true)}
        >
          <Plus size={16} aria-hidden="true" />
          {t("blogExtra.suggestArticle")}
        </button>
        <span className={styles.writePromptHint}>{t("blogExtra.writePromptHint")}</span>
      </div>

      <section className={styles.newsletter} aria-label={t("blog.newsletterTitle")}>
        <div className={styles.newsletterIcon} aria-hidden="true">
          <User size={20} />
        </div>
        <div className={styles.newsletterContent}>
          <h2 className={styles.newsletterTitle}>{t("blog.newsletterTitle")}</h2>
          <p className={styles.newsletterText}>{t("blog.newsletterText")}</p>
        </div>
        <div className={styles.newsletterForm}>
          <Input
            type="email"
            placeholder={t("blog.newsletterPlaceholder")}
            aria-label={t("blog.newsletterEmailLabel")}
          />
          <button type="button" className={styles.newsletterBtn}>{t("blog.newsletterBtn")}</button>
        </div>
      </section>
    </div>
  );
}
