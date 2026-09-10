"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { api, ContentFile, Lesson, VideoWatchProgress } from "@/lib/api";
import { ProgressRing } from "@/components/learning/ProgressRing";

// Real video playback + real watch-progress recording for the Privacy
// Foundation view — same presigned-URL-direct-to-MinIO architecture and the
// same accumulate/beacon/resume pattern as LegacyLearningView (see that
// file's comments for the full history of bugs this shape already fixes:
// silent fetch failures, silent <video> playback failures, position resume,
// URL refresh before the presigned TTL expires). This is new, independent
// code — not an extraction — so it doesn't risk touching what every other
// course's page still relies on.
export function VideoStep({
  lesson,
  video,
  courseId,
  userId,
  onWatchComplete,
}: {
  lesson: Lesson;
  video: ContentFile | null;
  courseId: string;
  userId?: string;
  onWatchComplete: (lessonId: string, percent: number) => void;
}) {
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [urlLoading, setUrlLoading] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [watchProgress, setWatchProgress] = useState<VideoWatchProgress | null>(null);

  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const lastPositionRef = useRef(0);
  const accumulatedRef = useRef(0);
  const lastBeaconAtRef = useRef(0);
  const resumedRef = useRef<string | null>(null);
  const watchCompleteFiredRef = useRef<string | null>(null);
  // ห้ามลากวิดีโอข้ามไปข้างหน้าเกินจุดที่เคยดูจริงแล้ว (นโยบาย: ต้องดูให้ครบ
  // ตามนาที ห้ามลากข้าม) — เหมือน LegacyLearningView.tsx ทุกประการ ลากถอยหลัง
  // ยังทำได้ปกติ และดูจบครบเกณฑ์แล้วปลดล็อกให้ลากอิสระ
  const maxReachedTimeRef = useRef(0);

  const flush = (position: number, duration?: number) => {
    if (!userId || !video) return;
    const delta = accumulatedRef.current;
    accumulatedRef.current = 0;
    lastBeaconAtRef.current = Date.now();
    if (delta <= 0 && position === lastPositionRef.current) return;
    api.content
      .recordWatchProgress(lesson.lessonId, userId, courseId, position, delta, duration)
      .then(setWatchProgress)
      .catch(() => {});
  };

  useEffect(() => {
    lastPositionRef.current = 0;
    accumulatedRef.current = 0;
    lastBeaconAtRef.current = 0;
    resumedRef.current = null;
    watchCompleteFiredRef.current = null;
    maxReachedTimeRef.current = 0;
    setWatchProgress(null);
    if (!userId || !video) return;
    api.content.getWatchProgress(lesson.lessonId, userId, courseId).then(setWatchProgress).catch(() => {});
    return () => {
      const el = videoElRef.current;
      if (el && accumulatedRef.current > 0) flush(el.currentTime, el.duration || undefined);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson.lessonId, userId, courseId, video?.contentFileId]);

  useEffect(() => {
    setVideoUrl(null);
    setUrlError(null);
    setUrlLoading(false);
    if (!video) return;
    if (video.externalLink) {
      setVideoUrl(video.externalLink);
      return;
    }
    let cancelled = false;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    setUrlLoading(true);
    const load = (isRefresh: boolean) => {
      api.content
        .getPresignedUrl(video.contentFileId)
        .then(({ url, expiresInSeconds }) => {
          if (cancelled) return;
          const el = videoElRef.current;
          const resumeAt = el && el.currentTime > 0 ? el.currentTime : null;
          const wasPlaying = !!el && !el.paused && !el.ended;
          setVideoUrl(url);
          setUrlError(null);
          setUrlLoading(false);
          if (el && resumeAt !== null) {
            const onLoaded = () => {
              el.currentTime = resumeAt;
              if (wasPlaying) el.play().catch(() => undefined);
              el.removeEventListener("loadedmetadata", onLoaded);
            };
            el.addEventListener("loadedmetadata", onLoaded);
          }
          refreshTimer = setTimeout(() => load(true), expiresInSeconds * 0.7 * 1000);
        })
        .catch((err: any) => {
          if (cancelled) return;
          setUrlLoading(false);
          if (isRefresh) {
            refreshTimer = setTimeout(() => load(true), 30_000);
          } else {
            setUrlError(err?.message || "โหลดวิดีโอไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
          }
        });
    };
    load(false);
    return () => {
      cancelled = true;
      if (refreshTimer) clearTimeout(refreshTimer);
    };
  }, [video, retryToken]);

  useEffect(() => {
    if (
      watchProgress &&
      watchProgress.status !== "completed" &&
      watchProgress.lastPositionSeconds > 0 &&
      resumedRef.current !== lesson.lessonId &&
      videoElRef.current
    ) {
      videoElRef.current.currentTime = watchProgress.lastPositionSeconds;
      lastPositionRef.current = watchProgress.lastPositionSeconds;
      maxReachedTimeRef.current = Math.max(maxReachedTimeRef.current, watchProgress.lastPositionSeconds);
      resumedRef.current = lesson.lessonId;
    }
  }, [watchProgress, lesson.lessonId]);

  const handleTimeUpdate = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const el = e.currentTarget;
    const step = el.currentTime - lastPositionRef.current;
    if (step > 0 && step < 2) accumulatedRef.current += step;
    // ต้องเช็ค step < 2 เหมือนบรรทัดบน — ไม่งั้นตอนกด/ลาก seek ไปข้างหน้า
    // (jump ใหญ่) เส้นนี้จะขยับ "จุดไกลสุดที่ดูแล้ว" ตามไปทันทีในติ๊กถัดไป
    // ก่อนที่ onSeeking/onSeeked จะทันดีดกลับ ทำให้ตรึงไม่อยู่จริง (พบจริง
    // 2026-08-31 — คลิก progress bar แล้วยังข้ามไปได้ทั้งที่มี guard อยู่แล้ว)
    if (step > 0 && step < 2 && el.currentTime > maxReachedTimeRef.current) maxReachedTimeRef.current = el.currentTime;
    lastPositionRef.current = el.currentTime;
    if (Date.now() - lastBeaconAtRef.current >= 5000) flush(el.currentTime, el.duration || undefined);

    if (lesson.completionRule !== "watch_percent") return;
    if (watchCompleteFiredRef.current === lesson.lessonId) return;
    if (!el.duration) return;
    const percent = (el.currentTime / el.duration) * 100;
    // นโยบาย 2026-08-31: ต้องดูวิดีโอครบ 100% ก่อนปลดล็อกบทเรียนถัดไป ทุกหมวด
    // ทุกบทเรียน — ตั้งใจไม่ใช้ lesson.completionThreshold จาก DB อีกต่อไป
    // ที่นี่ (เดิม default 90%) ให้ตรงกับ LegacyLearningView.tsx
    const threshold = 100;
    if (percent >= threshold) {
      watchCompleteFiredRef.current = lesson.lessonId;
      onWatchComplete(lesson.lessonId, percent);
    }
  };

  const handlePauseOrEnd = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const el = e.currentTarget;
    flush(el.currentTime, el.duration || undefined);
  };

  // ตรึงไม่ให้ลาก progress bar ไปข้างหน้าเกินจุดที่เคยดูจริง — ดูจบแล้ว (100%)
  // ปลดล็อกให้ลากได้อิสระ เพราะพิสูจน์แล้วว่าดูครบตามเกณฑ์ (watchPercent >= 100)
  // ตรงกับกติกา button unlock เดียวกัน (ไม่ใช้ watchProgress.status ที่อาจบ่อย
  // misaligned กับ policy "100% บังคับ")
  //
  // bar (ต่างจาก "ลาก" ต่อเนื่อง) ยังหลุดผ่านไปได้จริง — ยืนยันแล้ว 2026-08-31
  // ว่า set currentTime ซ้ำระหว่าง "seeking" ไม่น่าเชื่อถือพอเมื่อเป้าหมายอยู่
  // ไกล "seeked" (หลัง seek เสร็จสมบูรณ์) เชื่อถือได้กว่า จึงตรึงซ้ำอีกชั้น
  const clampVideoSeek = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const el = e.currentTarget;
    if ((watchProgress?.watchPercent ?? 0) >= 100) return;
    if (el.currentTime > maxReachedTimeRef.current + 0.5) {
      el.currentTime = maxReachedTimeRef.current;
    }
  };

  const handleError = () => {
    setVideoUrl(null);
    setUrlLoading(false);
    setUrlError("เล่นวิดีโอไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
  };

  if (!video) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-gray-200 bg-gray-50 py-16 text-center">
        <p className="text-[13px] text-muted">ยังไม่มีวิดีโอสำหรับบทเรียนนี้</p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-gray-200 overflow-hidden">
      {urlError ? (
        <div className="flex flex-col items-center justify-center gap-3 bg-black/90 py-16 text-center">
          <AlertTriangle size={24} className="text-amber-400" />
          <p className="text-[12.5px] text-white/90">{urlError}</p>
          <button
            onClick={() => {
              setUrlError(null);
              setRetryToken((t) => t + 1);
            }}
            className="flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-white/20"
          >
            <RefreshCw size={13} /> ลองใหม่
          </button>
        </div>
      ) : urlLoading && !videoUrl ? (
        <div className="flex items-center justify-center bg-black/90 py-16 text-[12.5px] text-white/70">
          กำลังโหลดวิดีโอ...
        </div>
      ) : videoUrl ? (
        <video
          ref={videoElRef}
          src={videoUrl}
          controls
          className="w-full bg-black"
          style={{ maxHeight: 480 }}
          onTimeUpdate={handleTimeUpdate}
          onSeeking={clampVideoSeek}
          onSeeked={clampVideoSeek}
          onPause={handlePauseOrEnd}
          onEnded={handlePauseOrEnd}
          onError={handleError}
        />
      ) : null}
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <div className="truncate text-[12.5px] font-semibold text-ink">{video.title || video.fileName}</div>
          {video.description && <div className="truncate text-[11.5px] text-muted">{video.description}</div>}
        </div>
        {watchProgress && (
          <div className="flex shrink-0 items-center gap-2">
            <ProgressRing percent={watchProgress.watchPercent} size={32} strokeWidth={3} />
            <span className="text-[11px] font-semibold text-muted">{Math.round(watchProgress.watchPercent)}%</span>
          </div>
        )}
      </div>
    </div>
  );
}
