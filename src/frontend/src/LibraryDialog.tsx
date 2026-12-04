import { useRef } from 'react';
import { api } from './api';
import { type Dialog } from './Portfolio';
import { type Account, type Category, type Entry, type Folder, type Library, ModalForm, field } from './ShellUI';

export type Pending = { projectId: string; projectToken: string; folderId: string | null; category: Category; name: string };
export type LibraryDialogType = Dialog | { kind: 'recover' };
export function LibraryDialog({ dialog, account, token, library, pending, setPending, saveEntry, saveFolder, removeFolder, close, view }: {
  dialog: LibraryDialogType; account: Account; token: string; library: Library; pending: Pending | null;
  setPending: (pending: Pending | null) => void; saveEntry: (entry: Entry) => void; saveFolder: (folder: Folder) => void;
  removeFolder: (id: string) => void; close: () => void; view: (entry: Entry) => void;
}) {
  const receipt = useRef<Pending | null>(pending);
  const manager = account.role === 'manager';
  const collection = manager ? '그룹' : '폴더';
  const titles = { create: '프로젝트 추가', join: '초대로 팀 참여', register: '프로젝트 코드 등록', recover: '프로젝트 등록 마무리', organize: '프로젝트 분류', rename: collection + ' 이름 수정', delete: collection + ' 삭제', 'new-folder': collection + ' 추가' };
  const current = dialog.kind === 'organize' ? dialog.entry : null;
  const defaultFolder = current?.folderId ?? ('folderId' in dialog ? dialog.folderId : '') ?? '';
  const defaultCategory = current?.category ?? ('category' in dialog ? dialog.category : undefined) ?? (dialog.kind === 'create' ? 'personal' : 'team');
  const folders = <label>{collection}<select name="folderId" defaultValue={defaultFolder}><option value="">미분류</option>{library.folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>;
  const categories = <label>프로젝트 유형<select name="category" defaultValue={defaultCategory}><option value="personal">개인 프로젝트</option><option value="team">팀 프로젝트</option></select></label>;
  async function save(data: FormData) {
    if (dialog.kind === 'delete') {
      await api('/api/accounts/folders/' + dialog.folder.id, { method: 'DELETE', token });
      removeFolder(dialog.folder.id);
      close();
      return;
    }
    if (dialog.kind === 'new-folder' || dialog.kind === 'rename') {
      const rename = dialog.kind === 'rename';
      const { folder } = await api<{ folder: Folder }>('/api/accounts/folders' + (rename ? '/' + dialog.folder.id : ''), {
        method: rename ? 'PATCH' : 'POST', token, body: { name: field(data, 'name') },
      });
      saveFolder(folder);
      close();
      return;
    }
    const category = data.get('category') === 'personal' ? 'personal' : 'team';
    const folderId = field(data, 'folderId') || null;
    if (dialog.kind === 'organize') {
      const { entry } = await api<{ entry: Entry }>('/api/accounts/projects/' + dialog.entry.project.id, {
        method: 'PATCH', token, body: { folderId, category },
      });
      saveEntry(entry);
      close();
      return;
    }
    if (dialog.kind === 'register') {
      const id = encodeURIComponent(field(data, 'id'));
      const { entry } = await api<{ entry: Entry }>('/api/accounts/projects/' + id, {
        method: 'PUT', token, body: { category, folderId },
      });
      saveEntry(entry);
      close();
      view(entry);
      return;
    }
    if (!receipt.current) {
      if (dialog.kind === 'recover') throw new Error('등록할 프로젝트 정보가 없습니다.');
      const create = dialog.kind === 'create';
      const join = dialog.kind === 'join';
      const id = field(data, 'id');
      const profile = { displayName: account.name, githubLogin: account.githubLogin };
      if (join && library.projects.some(entry => entry.project.id === id)) throw new Error('이미 참여한 프로젝트입니다.');
      const path = create ? '/api/projects' : '/api/projects/' + encodeURIComponent(id) + '/join';
      const body = create ? { name: field(data, 'name'), ...profile } : { code: field(data, 'code'), ...profile };
      const grant = await api<{ project: { id: string; name: string }; token: string }>(path, { method: 'POST', body });
      receipt.current = { projectId: grant.project.id, name: grant.project.name, projectToken: grant.token, folderId, category };
      setPending(receipt.current);
    }
    const saved = receipt.current;
    const { entry } = await api<{ entry: Entry }>('/api/accounts/projects/' + saved.projectId, { method: 'PUT', token,
      body: { projectToken: saved.projectToken, category: saved.category, folderId: library.folders.some(f => f.id === saved.folderId) ? saved.folderId : null } });
    saveEntry(entry);
    setPending(null);
    close();
    view(entry);
  }
  return <ModalForm title={titles[dialog.kind]} close={close} save={save} submitLabel={dialog.kind === 'delete' ? '삭제' : dialog.kind === 'join' ? '참여' : '저장'}>
    {['create', 'join', 'register', 'recover'].includes(dialog.kind) && pending ? <p>{pending.name} 프로젝트의 접근 권한을 계정에 저장합니다.</p> : <>
      {dialog.kind === 'create' && <label>프로젝트 이름<input autoFocus name="name" required maxLength={120} placeholder="프로젝트 이름을 입력해 주세요" /></label>}
      {(dialog.kind === 'register' || dialog.kind === 'join') && <><p className="modal-desc">{dialog.kind === 'join' ? '팀장이 공유한 프로젝트 코드와 초대 코드를 입력해 주세요.' : '공유받은 프로젝트 코드(UUID)를 입력해 주세요.'}</p>
        <label>프로젝트 코드 (UUID)<input name="id" required autoFocus autoCapitalize="none" spellCheck={false} /></label>
        {dialog.kind === 'join' && <label>초대 코드<input name="code" required autoCapitalize="none" spellCheck={false} /></label>}</>}
      {['create', 'join', 'register', 'organize'].includes(dialog.kind) && <>{categories}{folders}</>}
      {(dialog.kind === 'new-folder' || dialog.kind === 'rename') && <label>{collection} 이름<input autoFocus name="name" required maxLength={80} defaultValue={dialog.kind === 'rename' ? dialog.folder.name : ''} /></label>}
      {dialog.kind === 'delete' && <p>‘{dialog.folder.name}’ {manager ? '그룹을' : '폴더를'} 삭제할까요? 안에 있는 프로젝트는 미분류로 이동합니다.</p>}
    </>}
  </ModalForm>;
}
