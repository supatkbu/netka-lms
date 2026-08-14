"use client";

import { useParams } from "next/navigation";
import { DiscussionTopicDetailView } from "@/components/discussion/DiscussionTopicDetailView";

export default function ManagerDiscussionTopicDetailPage() {
  const params = useParams<{ topicId: string }>();
  return <DiscussionTopicDetailView basePath="/manager/discussion" topicId={params.topicId} />;
}
