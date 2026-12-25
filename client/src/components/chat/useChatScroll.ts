/** Keeps the newest message in view and loads older ones at the top. */
import { useCallback, useEffect, useRef, useState } from "react";
import { useTripsStore } from "../../store/tripsStore";
import type { GroupChatRoom } from "./useGroupChatRoom";

export function useChatScroll(room: GroupChatRoom, isSearching: boolean) {
  const { trip, messages, currentUserId, localOnly } = room;
  const loadMoreGroupMessages = useTripsStore((state) => state.loadMoreGroupMessages);
  const hasMore = trip?.chatHasMore ?? false;
  const [loadingMore, setLoadingMore] = useState(false);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const [unreadSinceScroll, setUnreadSinceScroll] = useState(0);
  const nearBottomRef = useRef(true);
  const lastMessageIdRef = useRef<string | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);

  const scrollMessagesToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    const container = messagesContainerRef.current;
    if (!container) return;
    requestAnimationFrame(() => {
      container.scrollTo({ top: container.scrollHeight, behavior });
    });
  }, []);

  useEffect(() => {
    if (isSearching) return;
    const lastMessage = messages.at(-1);
    const lastId = lastMessage?.id ?? null;
    const isNewMessage = lastId !== null && lastId !== lastMessageIdRef.current;
    lastMessageIdRef.current = lastId;

    if (!isNewMessage) {
      // Initial mount or unrelated re-render: snap to bottom without animation.
      const container = messagesContainerRef.current;
      if (container && nearBottomRef.current) {
        container.scrollTop = container.scrollHeight;
      }
      return;
    }

    if (nearBottomRef.current) {
      scrollMessagesToBottom();
    } else {
      const isOwn = lastMessage?.userId === currentUserId;
      if (isOwn) {
        // User just sent a message — always pin to bottom.
        nearBottomRef.current = true;
        setShowScrollToBottom(false);
        setUnreadSinceScroll(0);
        scrollMessagesToBottom();
      } else {
        setUnreadSinceScroll((prev) => prev + 1);
      }
    }
  }, [isSearching, messages, currentUserId, scrollMessagesToBottom]);

  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;

    const handleScroll = () => {
      const distanceFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
      const isNear = distanceFromBottom < 120;
      nearBottomRef.current = isNear;
      setShowScrollToBottom(!isNear);
      if (isNear && unreadSinceScroll !== 0) {
        setUnreadSinceScroll(0);
      }
    };

    container.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => container.removeEventListener("scroll", handleScroll);
  }, [trip?.id, unreadSinceScroll]);

  const scrollToBottom = () => {
    nearBottomRef.current = true;
    setShowScrollToBottom(false);
    setUnreadSinceScroll(0);
    scrollMessagesToBottom();
  };

  const handleLoadMore = async () => {
    if (!trip || loadingMore || !hasMore) return;
    setLoadingMore(true);
    const container = messagesContainerRef.current;
    const prevHeight = container?.scrollHeight ?? 0;
    try {
      const loaded = localOnly
        ? false
        : room.connection.loadMoreMessages
          ? await room.connection.loadMoreMessages()
          : await loadMoreGroupMessages(trip.id);
      if (loaded && container) {
        requestAnimationFrame(() => {
          const newHeight = container.scrollHeight;
          container.scrollTop += newHeight - prevHeight;
        });
      }
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    const container = messagesContainerRef.current;
    if (!sentinel || !container || !hasMore || isSearching) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void handleLoadMore();
      },
      { root: container, threshold: 0.1 },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasMore, isSearching, trip?.id]);

  return {
    messagesContainerRef,
    loadMoreSentinelRef,
    hasMore,
    loadingMore,
    loadMore: handleLoadMore,
    showScrollToBottom,
    unreadSinceScroll,
    scrollToBottom,
    /** Follows new content only while the visitor is at the end of the chat. */
    followIfNearBottom: useCallback(() => {
      if (nearBottomRef.current) scrollMessagesToBottom();
    }, [scrollMessagesToBottom]),
  };
}

export type ChatScroll = ReturnType<typeof useChatScroll>;
