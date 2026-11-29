import { cn } from "@/lib/utils";

/** Photo (signed URL) or initials. */
export function PersonAvatar({
  name,
  src,
  size = "md",
}: {
  name: string;
  src?: string | null;
  size?: "sm" | "md" | "lg";
}) {
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join("") || "?";
  const cls = cn(
    "inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-muted font-medium text-muted-foreground",
    size === "sm" && "size-8 text-xs",
    size === "md" && "size-10 text-sm",
    size === "lg" && "size-20 text-xl",
  );
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from private storage
    <img src={src} alt="" className={cn(cls, "object-cover")} />
  ) : (
    <span className={cls} aria-hidden>
      {initials}
    </span>
  );
}
