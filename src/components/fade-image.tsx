"use client";

import Image, { type ImageProps } from "next/image";
import media from "./media-image.module.css";

// Next calls onLoad after decoding, including cache hits before hydration.
export function FadeImage({ src, alt, ...props }: Omit<ImageProps, "src" | "onLoad" | "className"> & { src: string }) {
  return <Image key={src} src={src} alt={alt} {...props} className={media.fade}
    onLoad={event => { event.currentTarget.dataset.loaded = "true"; }}
    onError={alt ? event => {
      event.currentTarget.dataset.loaded = "true";
      props.onError?.(event);
    } : props.onError} />;
}
