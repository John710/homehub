import { Link } from "@/i18n/navigation";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="font-semibold font-serif text-3xl">404</h1>
      <p className="text-base-content/60">Страница не найдена.</p>
      <Link href="/" className="btn btn-primary btn-sm">
        На главную
      </Link>
    </div>
  );
}
