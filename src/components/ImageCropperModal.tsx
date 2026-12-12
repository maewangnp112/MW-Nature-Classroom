import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Crop as CropIcon,
  Maximize2,
  RotateCw,
  X,
} from 'lucide-react';
import {
  cropAndCompressImage,
  cropImageToFile,
  loadHtmlImage,
  rotateDataUrl90,
  type CropRect,
} from '../utils/imageUpload';

export interface CropPreset {
  id: string;
  label: string;
  ratio: number | null;
}

const CROP_PRESETS: CropPreset[] = [
  { id: '16:10', label: '16:10', ratio: 16 / 10 },
  { id: '3:2', label: '3:2', ratio: 3 / 2 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: 'free', label: 'อิสระ', ratio: null },
];

type DragHandle = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';

interface DragSession {
  mode: DragHandle;
  startClientX: number;
  startClientY: number;
  startCrop: CropRect;
  stageRect: { width: number; height: number };
}

interface Props {
  isOpen: boolean;
  imageSrc: string;
  title?: string;
  recommendedPresetId?: string;
  maxWidth?: number;
  maxChars?: number;
  outputMode?: 'dataUrl' | 'file';
  originalFileName?: string;
  onCancel: () => void;
  onConfirmDataUrl?: (dataUrl: string) => void;
  onConfirmFile?: (result: { file: File; previewDataUrl: string }) => void;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function buildCenteredCrop(
  natW: number,
  natH: number,
  ratio: number | null
): CropRect {
  if (!ratio || natW <= 0 || natH <= 0) {
    return { x: 0, y: 0, width: natW, height: natH };
  }
  const imgRatio = natW / natH;
  if (imgRatio > ratio) {
    const h = natH;
    const w = h * ratio;
    return { x: (natW - w) / 2, y: 0, width: w, height: h };
  }
  const w = natW;
  const h = w / ratio;
  return { x: 0, y: (natH - h) / 2, width: w, height: h };
}

export const ImageCropperModal: React.FC<Props> = ({
  isOpen,
  imageSrc,
  title = 'ครอปและจัดองค์ประกอบรูปภาพ',
  recommendedPresetId = '16:10',
  maxWidth = 1080,
  maxChars = 320000,
  outputMode = 'dataUrl',
  originalFileName = 'photo.jpg',
  onCancel,
  onConfirmDataUrl,
  onConfirmFile,
}) => {
  const [workingSrc, setWorkingSrc] = useState(imageSrc);
  const [natSize, setNatSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [selectedPresetId, setSelectedPresetId] =
    useState<string>(recommendedPresetId);
  const [crop, setCrop] = useState<CropRect>({
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  });
  const [dragSession, setDragSession] = useState<DragSession | null>(null);
  const [processing, setProcessing] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImgRef = useRef<HTMLImageElement | null>(null);

  const activePreset =
    CROP_PRESETS.find((p) => p.id === selectedPresetId) || CROP_PRESETS[0];

  useEffect(() => {
    if (!isOpen) return;
    setWorkingSrc(imageSrc);
    setSelectedPresetId(recommendedPresetId);
    setError(null);
  }, [isOpen, imageSrc, recommendedPresetId]);

  useEffect(() => {
    if (!isOpen || !workingSrc) return;
    let cancelled = false;
    setError(null);
    loadHtmlImage(workingSrc)
      .then((img) => {
        if (cancelled) return;
        loadedImgRef.current = img;
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        setNatSize({ width: w, height: h });
        const preset =
          CROP_PRESETS.find((p) => p.id === selectedPresetId) || CROP_PRESETS[0];
        setCrop(buildCenteredCrop(w, h, preset.ratio));
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : 'ไม่สามารถโหลดรูปภาพเพื่อครอปได้'
        );
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, workingSrc]);

  // Re-draw live cropped preview whenever crop or source changes
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    const img = loadedImgRef.current;
    if (!canvas || !img || crop.width <= 0 || crop.height <= 0) return;

    const previewMaxW = 240;
    const previewMaxH = 170;
    const cropRatio = crop.width / crop.height;

    let drawW = previewMaxW;
    let drawH = Math.round(drawW / cropRatio);
    if (drawH > previewMaxH) {
      drawH = previewMaxH;
      drawW = Math.round(drawH * cropRatio);
    }

    canvas.width = Math.max(20, drawW);
    canvas.height = Math.max(20, drawH);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(
      img,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      0,
      0,
      canvas.width,
      canvas.height
    );
  }, [crop, natSize, workingSrc]);

  // Pointer drag handling
  useEffect(() => {
    if (!dragSession) return;

    const handleMove = (e: PointerEvent) => {
      if (natSize.width <= 0 || natSize.height <= 0) return;
      const { mode, startClientX, startClientY, startCrop, stageRect } =
        dragSession;
      if (stageRect.width <= 0 || stageRect.height <= 0) return;

      const dx = ((e.clientX - startClientX) / stageRect.width) * natSize.width;
      const dy =
        ((e.clientY - startClientY) / stageRect.height) * natSize.height;
      const minSize = Math.max(24, Math.min(natSize.width, natSize.height) * 0.08);

      if (mode === 'move') {
        const nextX = clamp(startCrop.x + dx, 0, natSize.width - startCrop.width);
        const nextY = clamp(
          startCrop.y + dy,
          0,
          natSize.height - startCrop.height
        );
        setCrop({ ...startCrop, x: nextX, y: nextY });
        return;
      }

      const ratio = activePreset.ratio;
      if (!ratio) {
        let left = startCrop.x;
        let top = startCrop.y;
        let right = startCrop.x + startCrop.width;
        let bottom = startCrop.y + startCrop.height;

        if (mode.includes('w')) {
          left = clamp(startCrop.x + dx, 0, right - minSize);
        }
        if (mode.includes('e')) {
          right = clamp(
            startCrop.x + startCrop.width + dx,
            left + minSize,
            natSize.width
          );
        }
        if (mode.includes('n')) {
          top = clamp(startCrop.y + dy, 0, bottom - minSize);
        }
        if (mode.includes('s')) {
          bottom = clamp(
            startCrop.y + startCrop.height + dy,
            top + minSize,
            natSize.height
          );
        }
        setCrop({
          x: left,
          y: top,
          width: right - left,
          height: bottom - top,
        });
        return;
      }

      const isWest = mode.includes('w');
      const isNorth = mode.includes('n');
      const ax = isWest ? startCrop.x + startCrop.width : startCrop.x;
      const ay = isNorth ? startCrop.y + startCrop.height : startCrop.y;

      const maxW = isWest ? ax : natSize.width - ax;
      const maxH = isNorth ? ay : natSize.height - ay;
      const maxAllowedW = Math.min(maxW, maxH * ratio);
      const minAllowedW = Math.min(
        maxAllowedW,
        Math.max(minSize, minSize * ratio)
      );

      const candW = isWest ? startCrop.width - dx : startCrop.width + dx;
      const candH = isNorth ? startCrop.height - dy : startCrop.height + dy;

      const rawW =
        Math.abs(candW - startCrop.width) >=
        Math.abs(candH - startCrop.height) * ratio
          ? candW
          : candH * ratio;

      const nextW = clamp(rawW, minAllowedW, maxAllowedW);
      const nextH = nextW / ratio;
      const nextX = isWest ? ax - nextW : ax;
      const nextY = isNorth ? ay - nextH : ay;

      setCrop({
        x: nextX,
        y: nextY,
        width: nextW,
        height: nextH,
      });
    };

    const handleUp = () => {
      setDragSession(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [dragSession, natSize, activePreset.ratio]);

  if (!isOpen) return null;

  const startDrag = (mode: DragHandle, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    setDragSession({
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startCrop: crop,
      stageRect: { width: rect.width, height: rect.height },
    });
  };

  const handleSelectPreset = (preset: CropPreset) => {
    setSelectedPresetId(preset.id);
    if (natSize.width > 0 && natSize.height > 0) {
      setCrop(buildCenteredCrop(natSize.width, natSize.height, preset.ratio));
    }
  };

  const handleSelectFullImage = () => {
    setSelectedPresetId('free');
    if (natSize.width > 0 && natSize.height > 0) {
      setCrop({ x: 0, y: 0, width: natSize.width, height: natSize.height });
    }
  };

  const handleRotate = async () => {
    if (!workingSrc || rotating) return;
    setRotating(true);
    setError(null);
    try {
      const rotated = await rotateDataUrl90(workingSrc);
      setWorkingSrc(rotated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถหมุนภาพได้');
    } finally {
      setRotating(false);
    }
  };

  const handleConfirm = async () => {
    if (processing || !workingSrc || crop.width <= 0 || crop.height <= 0) {
      return;
    }
    setProcessing(true);
    setError(null);
    try {
      if (outputMode === 'file') {
        const result = await cropImageToFile(
          workingSrc,
          crop,
          originalFileName,
          Math.max(maxWidth, 1600)
        );
        onConfirmFile?.(result);
      } else {
        const result = await cropAndCompressImage(
          workingSrc,
          crop,
          maxWidth,
          maxChars
        );
        onConfirmDataUrl?.(result.dataUrl);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'ไม่สามารถบันทึกภาพที่ครอปได้'
      );
    } finally {
      setProcessing(false);
    }
  };

  const leftPct = natSize.width > 0 ? (crop.x / natSize.width) * 100 : 0;
  const topPct = natSize.height > 0 ? (crop.y / natSize.height) * 100 : 0;
  const widthPct =
    natSize.width > 0 ? (crop.width / natSize.width) * 100 : 100;
  const heightPct =
    natSize.height > 0 ? (crop.height / natSize.height) * 100 : 100;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 bg-[#162721]/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div className="bg-white rounded-2xl border border-[#518E45]/40 shadow-2xl max-w-4xl w-full overflow-hidden my-auto">
        {/* Header */}
        <div className="bg-[#20372F] text-[#F9F6EB] px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <CropIcon className="w-5 h-5 text-[#F1CA30] shrink-0" />
            <div className="min-w-0">
              <h3 className="font-display font-bold text-sm sm:text-base truncate">
                {title}
              </h3>
              <p className="text-[11px] text-[#F9F6EB]/75">
                ลากกรอบเพื่อเลื่อนตำแหน่ง หรือลากมุมกรอบเพื่อปรับขนาดและองค์ประกอบของภาพ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={processing}
            aria-label="ปิดหน้าต่างครอปภาพ"
            className="p-1.5 rounded-lg hover:bg-[#518E45]/40 text-[#F1CA30] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Aspect Ratio & Action Toolbar */}
        <div className="bg-[#F9F6EB] border-b border-[#518E45]/25 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-[#20372F] mr-1">
              สัดส่วนภาพ:
            </span>
            {CROP_PRESETS.map((preset) => {
              const isSelected = preset.id === selectedPresetId;
              const isRecommended = preset.id === recommendedPresetId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors border ${
                    isSelected
                      ? 'bg-[#20372F] text-[#F1CA30] border-[#20372F]'
                      : 'bg-white text-[#20372F] border-[#518E45]/35 hover:border-[#518E45]'
                  }`}
                >
                  {preset.label}
                  {isRecommended ? ' (แนะนำ)' : ''}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRotate}
              disabled={rotating || processing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white border border-[#518E45]/35 text-xs font-semibold text-[#20372F] hover:border-[#518E45] disabled:opacity-50"
            >
              <RotateCw className="w-3.5 h-3.5 text-[#518E45]" />
              <span>หมุน 90°</span>
            </button>
            <button
              type="button"
              onClick={handleSelectFullImage}
              disabled={processing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white border border-[#518E45]/35 text-xs font-semibold text-[#20372F] hover:border-[#518E45] disabled:opacity-50"
            >
              <Maximize2 className="w-3.5 h-3.5 text-[#518E45]" />
              <span>เลือกเต็มภาพ</span>
            </button>
          </div>
        </div>

        {/* Main Workspace: Stage + Live Preview */}
        <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 bg-[#162721] rounded-xl p-3 sm:p-4 flex items-center justify-center min-h-[260px] select-none">
            {workingSrc && (
              <div
                ref={stageRef}
                className="relative inline-block overflow-hidden max-w-full"
              >
                <img
                  src={workingSrc}
                  alt="ภาพต้นฉบับสำหรับครอป"
                  draggable={false}
                  className="block max-h-[52vh] max-w-full w-auto h-auto select-none pointer-events-none"
                />

                {natSize.width > 0 && crop.width > 0 && (
                  <div
                    onPointerDown={(e) => startDrag('move', e)}
                    style={{
                      left: `${leftPct}%`,
                      top: `${topPct}%`,
                      width: `${widthPct}%`,
                      height: `${heightPct}%`,
                      boxShadow: '0 0 0 9999px rgba(16, 28, 23, 0.62)',
                    }}
                    className="absolute border-2 border-[#F1CA30] cursor-move touch-none"
                  >
                    {/* Rule of thirds guide lines */}
                    <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3">
                      <div className="border-r border-b border-white/25" />
                      <div className="border-r border-b border-white/25" />
                      <div className="border-b border-white/25" />
                      <div className="border-r border-b border-white/25" />
                      <div className="border-r border-b border-white/25" />
                      <div className="border-b border-white/25" />
                      <div className="border-r border-white/25" />
                      <div className="border-r border-white/25" />
                      <div />
                    </div>

                    {/* 4 Corner Handles */}
                    <button
                      type="button"
                      aria-label="ปรับขนาดมุมซ้ายบน"
                      onPointerDown={(e) => startDrag('nw', e)}
                      className="absolute -top-2 -left-2 w-5 h-5 rounded-full bg-[#F1CA30] border-2 border-[#20372F] cursor-nwse-resize touch-none shadow"
                    />
                    <button
                      type="button"
                      aria-label="ปรับขนาดมุมขวาบน"
                      onPointerDown={(e) => startDrag('ne', e)}
                      className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-[#F1CA30] border-2 border-[#20372F] cursor-nesw-resize touch-none shadow"
                    />
                    <button
                      type="button"
                      aria-label="ปรับขนาดมุมซ้ายล่าง"
                      onPointerDown={(e) => startDrag('sw', e)}
                      className="absolute -bottom-2 -left-2 w-5 h-5 rounded-full bg-[#F1CA30] border-2 border-[#20372F] cursor-nesw-resize touch-none shadow"
                    />
                    <button
                      type="button"
                      aria-label="ปรับขนาดมุมขวาล่าง"
                      onPointerDown={(e) => startDrag('se', e)}
                      className="absolute -bottom-2 -right-2 w-5 h-5 rounded-full bg-[#F1CA30] border-2 border-[#20372F] cursor-nwse-resize touch-none shadow"
                    />

                    {/* Edge Handles for Freeform mode */}
                    {activePreset.ratio === null && (
                      <>
                        <button
                          type="button"
                          aria-label="ปรับขอบบน"
                          onPointerDown={(e) => startDrag('n', e)}
                          className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-6 h-3 rounded-full bg-[#F1CA30] border border-[#20372F] cursor-ns-resize touch-none"
                        />
                        <button
                          type="button"
                          aria-label="ปรับขอบล่าง"
                          onPointerDown={(e) => startDrag('s', e)}
                          className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-6 h-3 rounded-full bg-[#F1CA30] border border-[#20372F] cursor-ns-resize touch-none"
                        />
                        <button
                          type="button"
                          aria-label="ปรับขอบซ้าย"
                          onPointerDown={(e) => startDrag('w', e)}
                          className="absolute top-1/2 -left-1.5 -translate-y-1/2 w-3 h-6 rounded-full bg-[#F1CA30] border border-[#20372F] cursor-ew-resize touch-none"
                        />
                        <button
                          type="button"
                          aria-label="ปรับขอบขวา"
                          onPointerDown={(e) => startDrag('e', e)}
                          className="absolute top-1/2 -right-1.5 -translate-y-1/2 w-3 h-6 rounded-full bg-[#F1CA30] border border-[#20372F] cursor-ew-resize touch-none"
                        />
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Panel: Live Cropped Output Preview */}
          <div className="lg:col-span-4 space-y-4">
            <div className="rounded-xl bg-[#F9F6EB] border border-[#518E45]/30 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#20372F]">
                  ตัวอย่างภาพหลังครอป
                </span>
                <span className="text-[11px] font-mono text-[#518E45] font-semibold tabular-nums">
                  {Math.round(crop.width)} × {Math.round(crop.height)} px
                </span>
              </div>
              <div className="rounded-lg bg-white border border-[#518E45]/25 p-2 flex items-center justify-center min-h-[150px]">
                <canvas
                  ref={previewCanvasRef}
                  className="max-w-full max-h-[170px] rounded shadow-xs"
                />
              </div>
              <p className="text-[11px] text-[#20372F]/75 leading-relaxed">
                เลือกสัดส่วนให้ตรงกับกรอบแสดงผล หรือเลือก{' '}
                <strong className="text-[#20372F]">อิสระ / เลือกเต็มภาพ</strong>{' '}
                เพื่อจัดองค์ประกอบไม่ให้ส่วนสำคัญของภาพขาดหาย
              </p>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-300 text-xs text-red-800 font-medium">
                {error}
              </div>
            )}

            <div className="flex flex-col sm:flex-row lg:flex-col gap-2">
              <button
                type="button"
                onClick={handleConfirm}
                disabled={processing || rotating || crop.width <= 0}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#20372F] text-[#F1CA30] text-sm font-bold hover:bg-[#518E45] hover:text-white transition-colors disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>
                  {processing ? 'กำลังประมวลผลภาพ...' : 'ยืนยันครอปและใช้ภาพนี้'}
                </span>
              </button>
              <button
                type="button"
                onClick={onCancel}
                disabled={processing}
                className="w-full px-4 py-2.5 rounded-lg bg-stone-100 text-[#20372F] text-xs font-semibold hover:bg-stone-200 transition-colors"
              >
                ยกเลิก
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
