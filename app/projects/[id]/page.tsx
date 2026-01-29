import ProjectDetail from "@/components/dashboard/project-detail"

export default function ProjectPage({ params }: { params: { id: string } }) {
  return <ProjectDetail projectId={params.id} />
}
