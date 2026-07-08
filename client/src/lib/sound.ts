let cached: HTMLAudioElement | null = null;

function getAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined") return null;
  if (!cached) {
    cached = new Audio("/sounds/notification.mp3");
    cached.preload = "auto";
  }
  return cached;
}

export function playMessageSound(): void {
  if (typeof window === "undefined") return;
  const audio = getAudio();
  if (!audio) return;
  audio.currentTime = 0;
  void audio.play().catch(() => {
    // Autoplay may be blocked until a user gesture; ignore.
  });
}
