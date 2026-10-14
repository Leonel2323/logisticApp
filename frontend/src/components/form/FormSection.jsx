/** Section de formulaire : titre et explication à gauche (grand écran), champs à droite. */
export default function FormSection({ id, icon, title, description, last = false, children }) {
  const headingId = `section-${id}`;
  return (
    <section
      aria-labelledby={headingId}
      className={`grid gap-x-8 gap-y-4 px-4 py-6 sm:px-6 lg:grid-cols-3 ${last ? '' : 'border-b border-slate-100'}`}
    >
      <div className="flex gap-3 lg:block">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 lg:mb-3" aria-hidden="true">
          {icon}
        </span>
        <div>
          <h2 id={headingId} className="text-base font-semibold text-slate-900">
            {title}
          </h2>
          <p className="mt-1 text-sm text-slate-500">{description}</p>
        </div>
      </div>
      <div className="grid content-start gap-4 sm:grid-cols-2 lg:col-span-2">{children}</div>
    </section>
  );
}
