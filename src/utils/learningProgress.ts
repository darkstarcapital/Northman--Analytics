const STORAGE_KEY = 'northman_learning_progress_v1';
const MAX_RECENT = 6;

export interface RecentLessonEntry {
  slug: string;
  viewedAt: number;
}

export interface LearningProgressState {
  completedSlugs: string[];
  bookmarkedSlugs: string[];
  recentlyViewed: RecentLessonEntry[];
}

const DEFAULT_PROGRESS: LearningProgressState = {
  completedSlugs: [],
  bookmarkedSlugs: [],
  recentlyViewed: [],
};

export function readLearningProgress(): LearningProgressState {
  if (typeof window === 'undefined') return DEFAULT_PROGRESS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<LearningProgressState>;
    return {
      completedSlugs: Array.isArray(parsed.completedSlugs)
        ? parsed.completedSlugs.filter((s): s is string => typeof s === 'string')
        : [],
      bookmarkedSlugs: Array.isArray(parsed.bookmarkedSlugs)
        ? parsed.bookmarkedSlugs.filter((s): s is string => typeof s === 'string')
        : [],
      recentlyViewed: Array.isArray(parsed.recentlyViewed)
        ? parsed.recentlyViewed
            .filter(
              (r): r is RecentLessonEntry =>
                typeof r === 'object' &&
                r !== null &&
                typeof r.slug === 'string' &&
                typeof r.viewedAt === 'number'
            )
            .slice(0, MAX_RECENT)
        : [],
    };
  } catch {
    return DEFAULT_PROGRESS;
  }
}

function writeLearningProgress(next: LearningProgressState): LearningProgressState {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function toggleLessonCompleted(slug: string): LearningProgressState {
  const cur = readLearningProgress();
  const exists = cur.completedSlugs.includes(slug);
  const completedSlugs = exists
    ? cur.completedSlugs.filter((s) => s !== slug)
    : [...cur.completedSlugs, slug];
  return writeLearningProgress({ ...cur, completedSlugs });
}

export function toggleLessonBookmarked(slug: string): LearningProgressState {
  const cur = readLearningProgress();
  const exists = cur.bookmarkedSlugs.includes(slug);
  const bookmarkedSlugs = exists
    ? cur.bookmarkedSlugs.filter((s) => s !== slug)
    : [...cur.bookmarkedSlugs, slug];
  return writeLearningProgress({ ...cur, bookmarkedSlugs });
}

export function recordLessonViewed(slug: string): LearningProgressState {
  const cur = readLearningProgress();
  const filtered = cur.recentlyViewed.filter((r) => r.slug !== slug);
  const recentlyViewed = [{ slug, viewedAt: Date.now() }, ...filtered].slice(0, MAX_RECENT);
  return writeLearningProgress({ ...cur, recentlyViewed });
}
