"use client";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="text-center">
        <h2 className="text-xl font-bold text-marine mb-2">
          Une erreur est survenue
        </h2>
        <p className="text-gray-500 mb-6">
          {error.message || "Veuillez réessayer."}
        </p>
        <button
          onClick={reset}
          className="px-6 py-3 min-h-[44px] bg-up text-nuit rounded-lg font-bold hover:bg-amber-400"
        >
          Réessayer
        </button>
      </div>
    </div>
  );
}
