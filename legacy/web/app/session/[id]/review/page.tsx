import { ReviewFlow } from "@/components/review/review-flow";

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ReviewFlow sessionId={id} />;
}
