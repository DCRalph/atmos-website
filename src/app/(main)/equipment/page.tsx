import { EquipmentWizard } from "~/components/site/equipment/equipment-wizard";
import { pageMetadata } from "~/lib/seo-constants";
import { api, HydrateClient } from "~/trpc/server";

export const metadata = pageMetadata({
  title: "Equipment",
  description: "Rent professional audio and event packages from ATMOS.",
  path: "/equipment",
});

export default async function EquipmentPage() {
  await api.settings.pageBanners.prefetch();
  return (
    <HydrateClient>
      <EquipmentWizard />
    </HydrateClient>
  );
}
