"use client";

import { useParams } from "next/navigation";
import { DiscussionTopicDetailView } from "@/components/discussion/DiscussionTopicDetailView";

export default function DiscussionTopicDetailPage() {
  const params = useParams<{ topicId: string }>();
  return <DiscussionTopicDetailView basePath="/discussion" topicId={params.topicId} />;
}
