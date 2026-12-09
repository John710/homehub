import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-3xl font-semibold">404</h1>
      <p className="opacity-60">Страница не найдена.</p>
      <Link href="/" className="text-sm underline">
        На главную
      </Link>
    </div>
  );
}
