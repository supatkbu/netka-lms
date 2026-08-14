"use client";

import { useParams } from "next/navigation";
import { DiscussionTopicDetailView } from "@/components/discussion/DiscussionTopicDetailView";

export default function AdminDiscussionTopicDetailPage() {
  const params = useParams<{ topicId: string }>();
  return <DiscussionTopicDetailView basePath="/admin/discussion" topicId={params.topicId} />;
}
