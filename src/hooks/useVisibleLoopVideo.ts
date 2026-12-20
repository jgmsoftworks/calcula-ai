import { useEffect, useRef } from 'react';

type ConnectionInfo = EventTarget & { saveData?: boolean; effectiveType?: string };
type MobileVideo = { src: string; media: string };

export function useVisibleLoopVideo(src: string, mobile?: MobileVideo, eager = false) {
  const hostRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const mobileSrc = mobile?.src;
  const mobileMedia = mobile?.media;

  useEffect(() => {
    const host = hostRef.current;
    const video = videoRef.current;
    if (!host || !video) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const smallScreen = mobileMedia ? window.matchMedia(mobileMedia) : undefined;
    const connection = (navigator as Navigator & { connection?: ConnectionInfo }).connection;
    const shouldUsePoster = () => motion.matches || connection?.saveData ||
      connection?.effectiveType === 'slow-2g' || connection?.effectiveType === '2g';
    let visible = false;
    let disposed = false;
    let ready = eager;
    const hideVideo = () => { video.style.opacity = '0'; };
    const update = () => {
      if (disposed) return;
      const active = ready && visible && !document.hidden && !shouldUsePoster();
      if (!active) {
        video.pause();
        if (shouldUsePoster()) hideVideo();
        return;
      }
      const source = smallScreen?.matches && mobileSrc ? mobileSrc : src;
      if (video.getAttribute('src') !== source) {
        hideVideo();
        video.muted = true;
        video.defaultMuted = true;
        video.src = source;
      }
      void video.play().catch(() => { /* Keep the poster when autoplay is unavailable. */ });
    };
    const showVideo = () => {
      if (disposed || shouldUsePoster() || !visible || document.hidden) {
        video.pause();
        return;
      }
      video.style.opacity = '1';
    };
    // Let initial page resources finish before requesting decorative video.
    const start = () => { if (!disposed) { ready = true; update(); } };
    let idle: number | undefined;
    let timer: number | undefined;
    const schedule = () => {
      if (typeof window.requestIdleCallback === 'function') {
        idle = window.requestIdleCallback(start, { timeout: 2000 });
      } else {
        timer = window.setTimeout(start, 500);
      }
    };
    if (!eager) {
      if (document.readyState === 'complete') schedule();
      else window.addEventListener('load', schedule, { once: true });
    }
    const retry = () => {
      if (video.paused) update();
    };
    if (eager) {
      window.addEventListener('pageshow', retry);
      window.addEventListener('pointerdown', retry);
      window.addEventListener('keydown', retry);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio >= 0.2;
      update();
    }, { threshold: 0.2 });
    observer.observe(host);
    video.addEventListener('playing', showVideo);
    video.addEventListener('error', hideVideo);
    motion.addEventListener('change', update);
    smallScreen?.addEventListener('change', update);
    connection?.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);

    return () => {
      disposed = true;
      window.removeEventListener('load', schedule);
      window.removeEventListener('pageshow', retry);
      window.removeEventListener('pointerdown', retry);
      window.removeEventListener('keydown', retry);
      if (timer !== undefined) window.clearTimeout(timer);
      if (idle !== undefined) window.cancelIdleCallback(idle);
      observer.disconnect();
      video.removeEventListener('playing', showVideo);
      video.removeEventListener('error', hideVideo);
      motion.removeEventListener('change', update);
      smallScreen?.removeEventListener('change', update);
      connection?.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', update);
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [src, mobileSrc, mobileMedia, eager]);

  return { hostRef, videoRef };
}
