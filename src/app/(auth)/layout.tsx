import { LienConfidentialite } from "@/components/confidentialite/lien-confidentialite";
import { NOM_MARQUE, SIGNATURE_MARQUE } from "@/lib/marque";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-fond p-4">
      <div className="w-full max-w-md">{children}</div>
      <footer className="text-center text-xs text-gray-600 mt-8">
        &copy;2026 {NOM_MARQUE} · {SIGNATURE_MARQUE}<LienConfidentialite />
      </footer>
    </div>
  );
}
