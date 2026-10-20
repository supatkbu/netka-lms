"use client";

import { DiscussionInsightsOrgView } from "@/components/discussion/DiscussionInsightsOrgView";
import { SectionTabs, COMMUNITY_TABS } from "@/components/v2/SectionTabs";

export default function AdminDiscussionInsightsPage() {
  return (
    <>
      <div className="px-8 pt-8 max-w-6xl mx-auto">
        <SectionTabs tabs={COMMUNITY_TABS} className="mb-0" />
      </div>
      <DiscussionInsightsOrgView discussionBasePath="/admin/discussion" />
    </>
  );
}
