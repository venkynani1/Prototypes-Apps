export default function Loading() {
  return (
    <div className="arena-bg grid min-h-dvh place-items-center">
      <div className="flex gap-2" aria-label="Loading">
        {[0, 1, 2].map((i) => (
          <span key={i} className="pulse-dot size-3 rounded-full bg-cyan" style={{ animationDelay: `${i * 0.2}s` }} />
        ))}
      </div>
    </div>
  );
}
