import VIDEO from '@/assets/auth-mascot-sequence.mp4';
import POSTER from '@/assets/auth-mascot-sequence-poster.webp';
import { useVisibleLoopVideo } from '@/hooks/useVisibleLoopVideo';

// The native video compositor avoids copying every frame through JavaScript.
// The existing file contains all three clips and the crossfade at the loop boundary.
export function AuthAnimation() {
  const { hostRef, videoRef } = useVisibleLoopVideo(VIDEO);

  return (
    <div ref={hostRef} className="relative aspect-square w-full overflow-hidden lg:aspect-[180/278]" aria-hidden="true">
      <img src={POSTER} alt="" width={720} height={1112} loading="lazy" decoding="async" {...{ fetchpriority: 'low' }} draggable={false}
        className="absolute inset-0 h-full w-full object-cover object-[center_35%]" />
      <video ref={videoRef} muted loop playsInline width={720} height={1112}
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[center_35%] opacity-0"
        preload="none" controls={false} disablePictureInPicture disableRemotePlayback tabIndex={-1} />
    </div>
  );
}
