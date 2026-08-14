"use client";

import { useParams } from "next/navigation";
import { DiscussionTopicDetailView } from "@/components/discussion/DiscussionTopicDetailView";

export default function ExecutiveDiscussionTopicDetailPage() {
  const params = useParams<{ topicId: string }>();
  return <DiscussionTopicDetailView basePath="/executive/discussion" topicId={params.topicId} />;
}
