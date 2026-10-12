import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Card, Empty, PageHeader } from "@/components/ui";
import { createArtist } from "./actions";

export default async function ArtistsPage() {
  const user = await requireUser();
  const artists = await db.artist.findMany({
    where: { studioId: user.studioId },
    orderBy: { name: "asc" },
    include: { _count: { select: { members: true, projects: true } } },
  });
  return (
    <>
      <PageHeader title="Artists / Groups" />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="card overflow-x-auto lg:col-span-2">
          {artists.length === 0 ? <Empty>No artists yet.</Empty> : (
            <table className="data-table">
              <thead><tr><th>Name</th><th>Kind</th><th>Genre</th><th>Members</th><th>Projects</th></tr></thead>
              <tbody>
                {artists.map((a) => (
                  <tr key={a.id}>
                    <td><Link href={`/artists/${a.id}`} className="font-medium link">{a.name}</Link></td>
                    <td>{a.kind}</td><td>{a.genre}</td><td>{a._count.members}</td><td>{a._count.projects}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <Card title="Add artist or group">
          <form action={createArtist} className="space-y-3">
            <input name="name" required placeholder="Name" className="input" />
            <select name="kind" className="input"><option>Artist</option><option>Band</option><option>Group</option><option>Duo</option><option>Choir</option><option>Podcast</option></select>
            <input name="genre" placeholder="Genre" className="input" />
            <button className="btn-primary">Add</button>
          </form>
        </Card>
      </div>
    </>
  );
}
