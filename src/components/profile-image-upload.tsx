"use client";

import { useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { useLocale } from "@/components/locale-provider";

/**
 * Upload de imagem do perfil (avatar/banner) sem storage de arquivos.
 *
 * A imagem é recortada no centro e comprimida no cliente via canvas
 * (avatar 512x512, banner 1500x500) e enviada como data URL, que a API
 * guarda direto no banco. É uma solução temporária: quando houver
 * storage, trocar o envio por upload de arquivo e guardar só a URL.
 *
 * Os tetos abaixo são os mesmos validados no servidor
 * (src/app/api/profiles/route.ts e src/app/api/profiles/[id]/route.ts)
 * — manter os três lugares em sincronia.
 */
export const PROFILE_BIO_MAX_LENGTH = 280;
/** Teto do comprimento da data URL do avatar (~350 KB). */
export const PROFILE_AVATAR_MAX_DATA_URL_LENGTH = 350 * 1024;
/** Teto do comprimento da data URL do banner (~700 KB). */
export const PROFILE_BANNER_MAX_DATA_URL_LENGTH = 700 * 1024;

const MAX_SOURCE_BYTES = 15 * 1024 * 1024;
const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];

type ProfileImageUploadProps = {
  /** Rótulo em português, ex.: "Avatar" ou "Banner". */
  label: string;
  /** "avatar" = quadrado 512x512; "banner" = panorâmico 1500x500. */
  kind: "avatar" | "banner";
  /** Data URL ou URL http(s) atual; null = sem imagem (padrão). */
  value: string | null;
  onChange: (value: string | null) => void;
  /** Cor do perfil, usada no fundo do preview sem imagem. */
  fallbackColor?: string;
  /** Texto do preview sem imagem (ex.: inicial do nome). */
  fallbackText?: string;
  disabled?: boolean;
};

function targetSize(kind: "avatar" | "banner") {
  return kind === "avatar"
    ? { width: 512, height: 512, maxLength: PROFILE_AVATAR_MAX_DATA_URL_LENGTH }
    : { width: 1500, height: 500, maxLength: PROFILE_BANNER_MAX_DATA_URL_LENGTH };
}

/**
 * Recorte central na proporção alvo + compressão. Tenta WebP e cai
 * para JPEG (navegadores sem WebP no canvas devolvem PNG); se ainda
 * passar do teto, reduz qualidade e, por último, as dimensões.
 */
async function cropAndCompress(
  file: File,
  kind: "avatar" | "banner",
): Promise<string> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  const source: CanvasImageSource & { width: number; height: number } =
    bitmap ?? (await loadImageElement(file));
  try {
    const { width, height, maxLength } = targetSize(kind);
    const targetRatio = width / height;
    const sourceRatio = source.width / source.height;
    let cropWidth = source.width;
    let cropHeight = source.height;
    if (sourceRatio > targetRatio) {
      cropWidth = Math.round(source.height * targetRatio);
    } else {
      cropHeight = Math.round(source.width / targetRatio);
    }
    const cropX = Math.round((source.width - cropWidth) / 2);
    const cropY = Math.round((source.height - cropHeight) / 2);

    let scale = 1;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("canvas");
      context.drawImage(
        source,
        cropX,
        cropY,
        cropWidth,
        cropHeight,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      for (const quality of [0.82, 0.7, 0.58, 0.45]) {
        const webp = canvas.toDataURL("image/webp", quality);
        const dataUrl = webp.startsWith("data:image/webp")
          ? webp
          : canvas.toDataURL("image/jpeg", quality);
        if (dataUrl.length <= maxLength) return dataUrl;
      }
      scale *= 0.75;
    }
    throw new Error("too-large");
  } finally {
    bitmap?.close();
  }
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("invalid-image"));
    };
    image.src = url;
  });
}

export function ProfileImageUpload({
  label,
  kind,
  value,
  onChange,
  fallbackColor,
  fallbackText,
  disabled,
}: ProfileImageUploadProps) {
  const { t } = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { width, height } = targetSize(kind);
  const isAvatar = kind === "avatar";

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError(t("upload.invalidFormat"));
      return;
    }
    if (file.size > MAX_SOURCE_BYTES) {
      setError(t("upload.tooLarge"));
      return;
    }
    setProcessing(true);
    try {
      onChange(await cropAndCompress(file, kind));
    } catch {
      setError(
        t("upload.processError"),
      );
    } finally {
      setProcessing(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div style={{ display: "grid", gap: 8 }}>
      <span>
        {label}{" "}
        <small style={{ opacity: 0.75 }}>
          ({t("upload.centerCrop", { width, height })})
        </small>
      </span>
      <div
        style={{
          position: "relative",
          width: isAvatar ? 96 : "100%",
          maxWidth: isAvatar ? 96 : 480,
          aspectRatio: isAvatar ? "1 / 1" : "3 / 1",
          borderRadius: isAvatar ? "50%" : 12,
          overflow: "hidden",
          background: fallbackColor ?? "rgba(127,127,127,0.25)",
          display: "grid",
          placeItems: "center",
          color: "#fff",
          fontSize: isAvatar ? 36 : 16,
          fontWeight: 700,
        }}
      >
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element -- data URL local, sem otimização do Next
          <img
            src={value}
            alt={t("upload.previewAlt", { label: label.toLowerCase() })}
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
            }}
          />
        ) : (
          <span>{fallbackText ?? t("upload.noImage")}</span>
        )}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button
          type="button"
          disabled={disabled || processing}
          onClick={() => inputRef.current?.click()}
        >
          <ImagePlus size={15} />{" "}
          {processing
            ? t("upload.processing")
            : value
              ? t("upload.replace", { label: label.toLowerCase() })
              : t("upload.send", { label: label.toLowerCase() })}
        </button>
        {value && (
          <button
            type="button"
            disabled={disabled || processing}
            onClick={() => {
              setError(null);
              onChange(null);
            }}
          >
            <Trash2 size={15} /> {t("upload.removeDefault")}
          </button>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        aria-label={t("upload.sendLabel", { label: label.toLowerCase() })}
        onChange={(event) => void handleFile(event.target.files?.[0])}
      />
      {error && (
        <p role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      )}
    </div>
  );
}
