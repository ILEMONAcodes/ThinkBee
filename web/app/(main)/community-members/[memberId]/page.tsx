import { MemberProfile } from "@/components/chat/member-profile";

export default async function CommunityMemberPage({ params }: Readonly<{ params: Promise<{ memberId: string }> }>) {
  const { memberId } = await params;
  return <MemberProfile memberId={memberId} />;
}
