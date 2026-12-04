import { useState } from 'react';
import { type Account, type Category, type Entry, type Folder, type Library, type Member, type Navigate, type Route, Alert, Avatar, Button, Icon, PageTitle, categoryNames, roleNames, useAction } from './ShellUI';

export type Dialog =
  | { kind: 'create' | 'join' | 'register' | 'new-folder'; folderId?: string; category?: Category }
  | { kind: 'rename' | 'delete'; folder: Folder }
  | { kind: 'organize'; entry: Entry };
type Actions = {
  navigate: Navigate; openDialog: (dialog: Dialog) => void;
  view: (entry: Entry, memberId?: string) => void;
  favorite: (entry: Entry) => Promise<void>;
  favoriteMember: (entry: Entry, memberId: string) => Promise<void>;
};
function EntryCard({ entry, favorite, openDialog, view }: { entry: Entry } & Pick<Actions, 'favorite' | 'openDialog' | 'view'>) {
  const { busy, error, run } = useAction();
  const { project } = entry;
  return <article className="project-card shell-project-card" onClick={event => {
    if (event.target instanceof Element && !event.target.closest('button')) view(entry);
  }}>
    <div className="card-top"><span className="project-symbol">{project.name.slice(0, 1)}</span>
      <div><button type="button" className={'star' + (entry.favorite ? ' on' : '')} disabled={busy} aria-pressed={entry.favorite} aria-label={project.name + ' 즐겨찾기'} onClick={() => void run(() => favorite(entry))}><Icon name="star" /></button>
        <button type="button" className="star" aria-label={project.name + ' 분류 변경'} title="분류 변경" onClick={() => openDialog({ kind: 'organize', entry })}><Icon name="folder" /></button></div>
    </div><h3>{project.name}</h3><div className="badges"><span className="badge">{roleNames[entry.role]}</span><span className="badge badge-accent">{categoryNames[entry.category]} 프로젝트</span></div>
    <Alert text={error} /><button className="card-link" onClick={() => view(entry)} aria-label={project.name + ' 프로젝트 보기'}>프로젝트 보기 <span>→</span></button>
  </article>;
}
function CollectionCard({ folder, count, manager, navigate }: { folder: Folder; count: number; manager: boolean; navigate: Navigate }) {
  return <button className={manager ? 'group-card shell-folder' : 'folder-card shell-folder'} onClick={() => navigate('folder', folder.id)}>
    <div className="folder-icon"><Icon name="folder" size={manager ? 34 : 30} /></div>
    <h3>{folder.name}</h3><p>프로젝트 {count}개</p><span aria-hidden="true">→</span>
  </button>;
}
type MemberActions = Pick<Actions, 'favoriteMember' | 'view'>;
function MemberStar({ entry, member, favoriteMember }: { entry: Entry; member: Member } & Pick<MemberActions, 'favoriteMember'>) {
  const { busy, error, run } = useAction();
  const active = entry.favoriteMemberIds.includes(member.id);
  return <><button type="button" className={'star' + (active ? ' on' : '')} disabled={busy} aria-pressed={active}
    aria-label={member.displayName + ' 팀원 즐겨찾기'} onClick={() => void run(() => favoriteMember(entry, member.id))}><Icon name="star" /></button><Alert text={error} /></>;
}
function FavoriteMembers({ projects, view, favoriteMember }: { projects: Entry[] } & MemberActions) {
  const saved = projects.flatMap(entry => entry.project.members.filter(m => entry.favoriteMemberIds.includes(m.id)).map(member => ({ entry, member })));
  return <section><div className="section-heading"><h2>즐겨찾는 팀원</h2><span>{saved.length}명</span></div>
    {saved.length ? <div className="student-card-grid">{saved.map(({ entry, member }) => <article className="student-card" key={entry.project.id + member.id}>
      <MemberStar entry={entry} member={member} favoriteMember={favoriteMember} />
      <span className="avatar avatar-lg">{member.displayName.slice(0, 1)}</span><h3>{member.displayName}</h3><span className="badge">{roleNames[member.role]}</span>
      <p>{entry.project.name}</p><button className="shell-text-btn" onClick={() => view(entry, member.id)} aria-label={member.displayName + ' 공개 리포트 보기'}>공개 리포트 보기 →</button>
    </article>)}</div> : <p className="shell-empty">그룹의 팀원 명단에서 별을 눌러 즐겨찾기에 저장하세요.</p>}
  </section>;
}
function Roster({ projects, view, favoriteMember }: { projects: Entry[] } & MemberActions) {
  const [search, setSearch] = useState('');
  const [descending, setDescending] = useState(false);
  const rows = projects.flatMap(entry => entry.project.members.map(member => ({ member, entry })));
  const matches = rows.filter(({ member, entry }) => [member.displayName, member.githubLogin, entry.project.name].some(text => text?.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())))
    .sort((a, b) => (descending ? -1 : 1) * a.member.displayName.localeCompare(b.member.displayName, 'ko'));
  return <section className="table-wrap"><div className="table-toolbar"><div><h2>프로젝트 팀원</h2><span>{rows.length}건</span></div>
    <input aria-label="팀원 또는 프로젝트 검색" placeholder="팀원 또는 프로젝트 검색" value={search} onChange={e => setSearch(e.target.value)} />
    </div><div className="student-table"><table className="shell-roster"><thead><tr>
      <th>즐겨찾기</th><th aria-sort={descending ? 'descending' : 'ascending'}><button onClick={() => setDescending(!descending)}>이름 {descending ? '↓' : '↑'}</button></th><th>역할</th><th>GitHub</th><th>프로젝트</th><th>공개 리포트</th>
    </tr></thead><tbody>{matches.map(({ member, entry }) => <tr key={entry.project.id + member.id}>
      <td><MemberStar entry={entry} member={member} favoriteMember={favoriteMember} /></td>
      <td><strong><span className="avatar avatar-xs">{member.displayName.slice(0, 1)}</span>{member.displayName}</strong></td>
      <td><span className="badge">{roleNames[member.role]}</span></td><td>{member.githubLogin ? '@' + member.githubLogin : '미등록'}</td><td>{entry.project.name}</td>
      <td><button className="shell-text-btn" onClick={() => view(entry, member.id)} aria-label={member.displayName + ' 공개 리포트 보기'}>리포트 보기 →</button></td>
    </tr>)}</tbody></table></div>
    {!matches.length && <p className="shell-inline-empty">{rows.length ? '검색 결과가 없습니다.' : '프로젝트 코드를 등록하면 프로젝트의 팀원이 표시됩니다.'}</p>}
  </section>;
}
export function Portfolio({ account, library, route, navigate, openDialog, view, favorite, favoriteMember }: {
  account: Account; library: Library; route: Route;
} & Actions) {
  const [tab, setTab] = useState<Category>('personal');
  const { projects, folders } = library;
  const manager = account.role === 'manager';
  const collection = manager ? '그룹' : '폴더';
  const atHome = route.page === 'home';
  const folder = route.page === 'folder' ? folders.find(item => item.id === route.id) : undefined;
  const favorites = route.page === 'favorites';
  const category = route.page === 'team' || route.page === 'personal' ? route.page : tab;
  const shown = projects.filter(entry => {
    if (favorites) return entry.favorite;
    if (folder) return entry.folderId === folder.id;
    if (manager) return !entry.folderId;
    return entry.category === category && !entry.folderId;
  });
  const visibleFolders = folders.filter(f => manager || projects.some(e => e.folderId === f.id && e.category === category) || !projects.some(e => e.folderId === f.id));
  const showFolders = !favorites && !folder;
  const groupedFavorites = manager && favorites;
  const favoriteGroups = new Map<string | null, Entry[]>();
  if (groupedFavorites) {
    for (const entry of shown) {
      const group = favoriteGroups.get(entry.folderId);
      if (group) group.push(entry);
      else favoriteGroups.set(entry.folderId, [entry]);
    }
  }
  const projectCard = (entry: Entry) => <EntryCard key={entry.project.id} entry={entry} favorite={favorite} openDialog={openDialog} view={view} />;
  if (route.page === 'folder' && !folder) return <><p className="shell-empty">{manager ? '그룹을' : '폴더를'} 찾을 수 없습니다.</p><Button onClick={() => navigate('home')}>목록으로</Button></>;
  const actions = <>{folder && <><Button variant="ghost" onClick={() => openDialog({ kind: 'rename', folder })}>이름 수정</Button>
    <Button variant="ghost" onClick={() => openDialog({ kind: 'delete', folder })}>{collection} 삭제</Button></>}
    {!folder && <Button variant="secondary" onClick={() => openDialog({ kind: 'new-folder' })}><Icon name="folder" size={17} />{collection} 추가</Button>}
    {!manager && <Button variant="secondary" onClick={() => openDialog({ kind: 'join', folderId: folder?.id })}>초대로 참여</Button>}
    <Button onClick={() => openDialog({ kind: manager ? 'register' : 'create', folderId: folder?.id, category: manager ? 'team' : category })}><Icon name="plus" size={17} />{manager ? '프로젝트 코드 등록' : '프로젝트 추가'}</Button></>;
  const title = folder?.name ?? (favorites ? '즐겨찾기' : manager ? '그룹' : atHome ? account.name + '님의 포트폴리오' : categoryNames[category] + ' 프로젝트');
  const description = favorites ? '저장한 프로젝트와 리포트를 확인하세요.' : manager ? '프로젝트 코드를 받은 프로젝트와 팀원을 그룹별로 살펴보세요.' : atHome ? '꾸준히 기록한 프로젝트가 나만의 경쟁력이 됩니다.' : '프로젝트와 폴더를 한곳에서 관리하세요.';
  return <>
    {folder && <button className="back-link" onClick={() => navigate('home')}><Icon name="back" />{manager ? '그룹 목록' : '포트폴리오'}</button>}
    <PageTitle eyebrow={favorites ? 'FAVORITES' : manager ? 'GROUP MANAGEMENT' : 'MY PORTFOLIO'} title={title} description={description} actions={favorites ? undefined : actions} />
    {atHome && !manager && <section className="profile-summary"><Avatar name={account.name} photo={account.avatar} size="lg" /><div><span className="badge">팀원</span><h2>{account.name}</h2>{account.bio && <p>{account.bio}</p>}</div><div className="profile-stat"><strong>{projects.length}</strong><span>전체 프로젝트</span></div></section>}
    {atHome && manager && <section className="manager-summary"><div><span>전체 그룹</span><strong>{folders.length}</strong></div><div><span>등록한 프로젝트</span><strong>{projects.length}</strong></div></section>}
    {atHome && !manager && <div className="tabs">{(['personal', 'team'] as const).map(c => <button key={c} aria-pressed={tab === c} className={tab === c ? 'active' : ''} onClick={() => setTab(c)}>{categoryNames[c]} 프로젝트</button>)}</div>}
    {showFolders && manager && <><div className="section-heading"><h2>내 그룹</h2><span>{folders.length}개</span></div><div className="group-grid">
      {visibleFolders.map(f => <CollectionCard key={f.id} folder={f} count={projects.filter(e => e.folderId === f.id).length} manager navigate={navigate} />)}
    </div>{!folders.length && <p className="shell-empty">새 그룹을 만들어 평가할 프로젝트를 모아 보세요.</p>}</>}
    <div className="section-heading"><h2>{groupedFavorites ? '그룹별 즐겨찾는 프로젝트' : favorites ? '저장한 프로젝트' : folder ? '프로젝트' : manager ? '미분류 프로젝트' : categoryNames[category] + ' 프로젝트'}</h2>
      <span>{shown.length + (showFolders && !manager ? visibleFolders.length : 0)}개 항목</span></div>
    {groupedFavorites ? Array.from(favoriteGroups, ([id, entries]) => <section key={id ?? 'unassigned'} className="shell-favorite-group">
      <h3>{folders.find(f => f.id === id)?.name ?? '미분류'}</h3>
      <div className="card-grid">{entries.map(projectCard)}</div>
    </section>) : <div className="card-grid">
      {showFolders && !manager && visibleFolders.map(f => <CollectionCard key={f.id} folder={f} count={projects.filter(e => e.folderId === f.id).length} manager={false} navigate={navigate} />)}
      {shown.map(projectCard)}
    </div>}{!shown.length && !(showFolders && !manager && visibleFolders.length) && <p className="shell-empty">{favorites ? '프로젝트 카드의 별을 눌러 즐겨찾기에 저장하세요.' : folder ? '프로젝트 카드의 폴더 아이콘을 눌러 이곳으로 이동할 수 있습니다.' : manager ? '미분류 프로젝트가 없습니다.' : '아직 프로젝트가 없습니다. 새 프로젝트를 추가하거나 팀 초대로 참여하세요.'}</p>}
    {groupedFavorites && <FavoriteMembers projects={projects} view={view} favoriteMember={favoriteMember} />}
    {manager && !favorites && (folder || shown.length > 0) && <div className="shell-roster-block"><Roster projects={shown} view={view} favoriteMember={favoriteMember} /></div>}
  </>;
}
