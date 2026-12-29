import { describe, expect, it, vi } from "vitest";

import type { ApiSchema, accountApi } from "@/lib/api/client";
import type { SetupDraft } from "@/lib/db/onboarding";
import { emptyProfile } from "@/lib/onboarding/forms";
import { syncJobs, type SyncStore } from "@/lib/onboarding/sync";

const profile: ApiSchema["ProfileResponse"] = { display_name: "AdaFarm", full_name: "Ada Farmer", bio: "Farmer", area_state: null, area_lga: null, country_code: "NG", experience_level: "beginner", hive_count: 0, organization: null, photo_key: null, show_experience: true, show_hive_count: false, show_organization: false, community_welcome_seen: false, show_crops: false, show_hive_type: false, created_at: "2026-11-07T00:00:00Z", updated_at: "2026-11-07T00:00:00Z" };
const farm: ApiSchema["FarmResponse"] = { id: "farm-server-id", client_id: "farm-client-id", name: "North", kind: "bees", created_at: profile.created_at, updated_at: profile.updated_at };

function fixture() {
  let draft: SetupDraft | undefined = { ownerId: "owner", profileJob: { id: "profile-job", payload: { ...emptyProfile, display_name: "AdaFarm", full_name: "Ada Farmer", bio: "Farmer" } }, farmJob: { id: "farm-job", farm, units: [{ client_id: "hive-client-id", kind: "hive", name: "Hive 1", details: {} }] } };
  const store: SyncStore = {
    read: async () => structuredClone(draft),
    change: async (_, update) => { if (draft) update(draft); },
  };
  const api = {
    saveProfile: vi.fn(async () => profile), createFarm: vi.fn(async () => farm),
    createUnit: vi.fn(async (_owner, farmId, data) => ({ ...data, farm_id: farmId, id: "hive-server-id", created_at: profile.created_at, updated_at: profile.updated_at })),
  } as unknown as typeof accountApi;
  return { store, api, get: () => draft, clear: () => { draft = undefined; } };
}

describe("durable setup sync", () => {
  it("retains work and reuses client IDs after a partial farm failure", async () => {
    const { store, api, get } = fixture();
    vi.mocked(api.createUnit).mockRejectedValueOnce(new Error("Connection lost"));
    await expect(syncJobs("owner", api, store)).rejects.toThrow();
    expect(get()?.profileJob).toBeUndefined();
    expect(get()?.farmJob?.units[0].client_id).toBe("hive-client-id");
    await syncJobs("owner", api, store);
    expect(api.saveProfile).toHaveBeenCalledTimes(1);
    expect(api.createFarm).toHaveBeenNthCalledWith(1, "owner", farm);
    expect(api.createFarm).toHaveBeenNthCalledWith(2, "owner", farm);
    expect(api.createUnit).toHaveBeenNthCalledWith(2, "owner", "farm-server-id", expect.objectContaining({ client_id: "hive-client-id" }));
    expect(get()?.farmJob).toBeUndefined();
  });
  it("sends blank optional details as null", async () => {
    const { store, api, get } = fixture();
    await syncJobs("owner", api, store);
    expect(api.saveProfile).toHaveBeenCalledWith("owner", expect.objectContaining({
      display_name: "AdaFarm", area_state: null, area_lga: null, organization: null,
    }));
    expect(get()?.profileJob).toBeUndefined();
  });
  it("keeps a supplied region without changing the saved LGA", async () => {
    const { store, api } = fixture();
    await store.change("owner", (draft) => { draft.profileJob!.payload.area_state = "Oyo"; });
    await syncJobs("owner", api, store);
    const payload = vi.mocked(api.saveProfile).mock.calls[0][1];
    expect(payload.area_state).toBe("Oyo");
    expect(payload).not.toHaveProperty("area_lga");
  });
  it("preserves a newer profile edit while an earlier request is in flight", async () => {
    const { store, api, get } = fixture();
    vi.mocked(api.saveProfile).mockImplementationOnce(async () => {
      await store.change("owner", (draft) => { draft.profileJob = { id: "new-edit", payload: { ...emptyProfile, display_name: "NewName", full_name: "New name" } }; });
      return profile;
    });
    await syncJobs("owner", api, store);
    expect(get()?.profileJob?.id).toBe("new-edit");
  });
  it("does not restore a cleared local account after a request finishes", async () => {
    const { store, api, get, clear } = fixture();
    vi.mocked(api.saveProfile).mockImplementationOnce(async () => { clear(); return profile; });
    await syncJobs("owner", api, store);
    expect(get()).toBeUndefined();
  });
});
