import { Suspense } from "react";
import { AddCategory, CategoryLine } from "@/app/app/settings/categories/category-forms";
import { requireActor } from "@/auth/current";
import { BackLink } from "@/components/back-link";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { categoriesInUse } from "@/entries/edit-categories";

export const metadata = { title: "หมวด" };

export default function CategoriesPage() {
  return (
    <>
      <BackLink href="/app/settings">ตั้งค่า</BackLink>
      <h1 className="mb-3 text-2xl font-bold">หมวด</h1>
      <Suspense fallback={<p role="status">กำลังโหลด…</p>}>
        <Categories />
      </Suspense>
    </>
  );
}

const SIDES = [
  { direction: "expense", title: "รายจ่าย", label: "เพิ่มหมวดรายจ่าย" },
  { direction: "income", title: "รายรับ", label: "เพิ่มหมวดรายรับ" },
] as const;

async function Categories() {
  const { userId, businessId } = await requireActor("/app/settings/categories");
  const all = await withScope(getDb(), { userId }, (tx) => categoriesInUse(tx, businessId));
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {SIDES.map(({ direction, title, label }) => (
        <section key={direction} className="min-w-0 rounded-card bg-card px-4 py-5">
          <h2 className="text-lg font-bold">{title}</h2>
          <ul className="mt-2 divide-y divide-line">
            {all
              .filter((category) => category.direction === direction)
              .map((category) => (
                <li key={category.id} className="py-1">
                  <CategoryLine category={category} />
                </li>
              ))}
          </ul>
          <AddCategory direction={direction} label={label} />
        </section>
      ))}
    </div>
  );
}
