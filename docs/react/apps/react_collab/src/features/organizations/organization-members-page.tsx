import { members } from "../../shared/data/demo";

export function OrganizationMembersPage() {
  return (
    <section className="rounded-xl border border-line bg-panel p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] tracking-[0.18em] text-muted uppercase">
            Access control
          </p>
          <h2 className="mt-2 font-display text-2xl">组织成员</h2>
        </div>
        <span className="rounded-full border border-line px-3 py-1 font-mono text-[10px] text-muted">
          read-only demo
        </span>
      </div>

      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-sm">
          <thead className="border-b border-line font-mono text-[10px] tracking-wide text-muted uppercase">
            <tr>
              <th className="py-3">成员</th>
              <th className="py-3">组织角色</th>
              <th className="py-3">项目角色</th>
              <th className="py-3">状态</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {members.map((member) => (
              <tr key={member.id}>
                <td className="py-3 font-medium">{member.name}</td>
                <td className="py-3 text-muted">{member.role}</td>
                <td className="py-3 text-muted">{member.projectRole}</td>
                <td className="py-3 text-accent">active</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
