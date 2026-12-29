import { useState } from "react";

type QrImageCropProps = {
  src: string;
  zoom: number;
  positionY: number;
  className: string;
  label: string;
  testId?: string;
};

export default function QrImageCrop({
  src,
  zoom,
  positionY,
  className,
  label,
  testId,
}: QrImageCropProps) {
  const [imageState, setImageState] = useState<{ src: string; aspectRatio: number; failed: boolean } | null>(null);
  const currentImageState = imageState?.src === src ? imageState : null;
  const aspectRatio = currentImageState?.aspectRatio ?? 0;
  const failed = currentImageState?.failed ?? false;
  const safeZoom = Math.min(2.5, Math.max(1, Number(zoom) || 1));
  const safePosition = Math.min(100, Math.max(0, Number(positionY) || 0));

  const imageTop = aspectRatio
    ? (100 - safeZoom * aspectRatio * 100) * (safePosition / 100)
    : 0;

  return (
    <div
      className={`qr-crop-frame ${className}`}
      role="img"
      aria-label={label}
      data-testid={testId}
    >
      {src && !failed && (
        <img
          src={src}
          alt=""
          className="qr-crop-image"
          style={{
            width: `${safeZoom * 100}%`,
            left: `${(100 - safeZoom * 100) / 2}%`,
            top: `${imageTop}%`,
            opacity: aspectRatio ? 1 : 0,
          }}
          onLoad={(event) => {
            const image = event.currentTarget;
            const nextAspectRatio = image.naturalHeight / Math.max(1, image.naturalWidth);
            setImageState({
              src,
              aspectRatio: Number.isFinite(nextAspectRatio) ? nextAspectRatio : 0,
              failed: false,
            });
          }}
          onError={() => setImageState({ src, aspectRatio: 0, failed: true })}
        />
      )}
      {(!src || failed || !aspectRatio) && (
        <span className="qr-crop-message">
          {failed ? "QR image unavailable" : src ? "Loading QR…" : "Upload a QR image to preview it here."}
        </span>
      )}
    </div>
  );
}
