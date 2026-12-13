"use client";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div role="alert">
      <h1>Something went wrong</h1>
      <p className="muted">The notes service did not answer. Is the API running?</p>
      <button type="button" onClick={() => reset()}>
        Try again
      </button>
    </div>
  );
}
