import { useEffect, useState } from "react";

const HERO_SUMMER = "/hero-summer.webm";
const HERO_WINTER = "/hero-winter.webm";

function isWinterMonth(month: number): boolean {
  return month === 11 || month === 0 || month === 1;
}

export default function Hero() {
  const [videoSrc, setVideoSrc] = useState(HERO_SUMMER);

  useEffect(() => {
    setVideoSrc(isWinterMonth(new Date().getMonth()) ? HERO_WINTER : HERO_SUMMER);
  }, []);

  return (
    <section className="relative h-[85svh] min-h-[600px] w-full overflow-hidden" aria-label="Vandrouka travel video">
      <div className="absolute inset-0 z-0">
        <video
          key={videoSrc}
          src={videoSrc}
          autoPlay
          loop
          muted
          playsInline
          className="w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-black/10 z-10 block" />
      </div>
    </section>
  );
}
