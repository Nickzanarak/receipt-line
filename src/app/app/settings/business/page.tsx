import { Suspense } from "react";
import { BUSINESS_TYPES } from "@/accounts/fields";
import { settingsOf } from "@/accounts/settings";
import { SettingsForm } from "@/app/app/settings/business/settings-form";
import { requireActor } from "@/auth/current";
import { BackLink } from "@/components/back-link";
import { Loading } from "@/components/pen";
import { Turn } from "@/components/turn";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";

export const metadata = { title: "ข้อมูลธุรกิจ" };

export default function BusinessPage() {
  return (
    <Turn>
      <div className="max-w-xl">
        <BackLink href="/app/settings">ตั้งค่า</BackLink>
        <h1 className="mb-3 text-4xl leading-snug font-bold">ข้อมูลธุรกิจ</h1>
        <Suspense fallback={<Loading />}>
          <Business />
        </Suspense>
      </div>
    </Turn>
  );
}

async function Business() {
  const actor = await requireActor("/app/settings/business");
  const settings = await withScope(getDb(), { userId: actor.userId }, (tx) => settingsOf(tx, actor));
  return (
    <div className="slip">
      <SettingsForm settings={settings} businessTypes={BUSINESS_TYPES} />
    </div>
  );
}
