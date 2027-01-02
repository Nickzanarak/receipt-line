/** Two answers side by side, one of them chosen. */
export function Choice({
  name,
  label,
  hint,
  chosen,
  options,
  onChoose,
}: {
  name: string;
  label: string;
  hint?: string;
  chosen: string;
  options: [value: string, label: string][];
  onChoose?: (value: string) => void;
}) {
  return (
    <fieldset>
      <legend className="font-medium">{label}</legend>
      {hint && <p className="text-sm text-quiet">{hint}</p>}
      <div className="relative mt-1 grid grid-cols-2 gap-1 rounded-control border border-field p-1 before:absolute before:inset-y-1 before:left-1 before:w-[calc(50%-0.375rem)] before:rounded-[0.125rem] before:bg-ink before:transition-[translate] before:duration-350 before:ease-settle has-[label:last-child_:checked]:before:translate-x-[calc(100%+0.25rem)]">
        {options.map(([value, text]) => (
          <label
            key={value}
            className="relative grid min-h-11 cursor-pointer place-items-center rounded-[0.125rem] transition-colors duration-200 has-checked:font-semibold has-checked:text-paper has-focus-visible:outline-3 has-focus-visible:outline-brand"
          >
            <input
              type="radio"
              name={name}
              value={value}
              defaultChecked={chosen === value}
              onChange={() => onChoose?.(value)}
              className="sr-only"
            />
            {text}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
