"use client";
import Image from "next/image";
import { useState } from "react";
export function ProductGallery({ images, name }: { images: { url: string; alt: string }[]; name: string }) {
  const [index, setIndex] = useState(0);
  const photos = images.length ? images : [{ url: "/images/equipment.svg", alt: `Ilustração de ${name}` }];
  const selected = photos[index] ?? photos[0];
  return <div className="product-gallery"><div className="product-gallery-frame"><Image src={selected.url} alt={selected.alt} fill sizes="(max-width: 800px) 100vw, 50vw" unoptimized priority /></div><div className="gallery-thumbs">{photos.map((photo, i) => <button key={`${photo.url}-${i}`} type="button" aria-label={`Ver foto ${i + 1}`} aria-pressed={index === i} onClick={() => setIndex(i)}><Image src={photo.url} alt={photo.alt} width={90} height={65} unoptimized /></button>)}</div></div>;
}
