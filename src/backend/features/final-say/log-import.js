import { stripVTControlCharacters } from 'node:util';
import { RequestError } from '../../shared/request-error.js';

const maxEntries = 30;
const maxEntryLength = 12_000;
const roleLabels = /^(user|human|prompt|question|사용자|질문|assistant|answer|claude(?: code)?|codex|답변):[ \t]*(.*)$/i;
const userLabels = /^(user|human|prompt|question|사용자|질문)$/i;
const chatGptRoleLabels = /^(user|사용자|assistant|chatgpt):[ \t]*(.*)$/i;
const markdownHeading = /^## (User|Assistant|Plan|Reasoning|Activity)[ \t]*$/;
const terminalRole = /^(❯|[⏺●])(?:[ \t]+(.*))?$/;
const claudeToolCall = /^(?:Bash|Read|Write|Edit|MultiEdit|Glob|Grep|LS|NotebookEdit|WebFetch|WebSearch|Task|Agent|Skill|TodoWrite|AskUserQuestion|mcp__\w+)\(/;
const localCommandOutput = /^\s*<local-command-(?:caveat|stdout|stderr)\b/;

function trimBlankLines(text) {
  const lastText = text.trimEnd().length;
  if (lastText === 0) return '';
  const firstText = text.length - text.trimStart().length;
  const start = text.lastIndexOf('\n', firstText - 1) + 1;
  const end = text.indexOf('\n', lastText);
  return end < 0 ? text.slice(start) : text.slice(start, end);
}

function exchangeEntries(messages) {
  const entries = [];
  let prompt;
  let answers = [];

  function finishExchange() {
    if (answers.length === 0) {
      throw new RequestError(400, '질문에 연결된 답변이 없습니다. 질문과 답변이 모두 있는 대화 기록을 입력해 주세요.');
    }
    const answer = answers.join('\n\n');
    if (prompt.length > maxEntryLength || answer.length > maxEntryLength) {
      throw new RequestError(400, `${entries.length + 1}번째 질문과 답변은 각각 12,000자 이내로 입력해 주세요.`);
    }
    if (entries.length === maxEntries) {
      throw new RequestError(400, '대화 기록은 질문·답변 30건까지 가져올 수 있습니다. 기록을 나누어 입력해 주세요.');
    }
    entries.push({ prompt, answer });
  }

  for (const { role, text } of messages) {
    if (!text.trim()) {
      throw new RequestError(400, '질문 또는 답변이 비어 있습니다. 텍스트가 포함된 대화 기록을 입력해 주세요.');
    }
    if (role === 'user') {
      if (prompt !== undefined) finishExchange();
      prompt = text;
      answers = [];
    } else {
      if (prompt === undefined) {
        throw new RequestError(400, '답변에 연결된 질문이 없습니다. 질문부터 시작하는 대화 기록을 입력해 주세요.');
      }
      answers.push(text);
    }
  }

  if (prompt === undefined) {
    throw new RequestError(400, '대화 기록에서 질문과 답변을 찾을 수 없습니다. 선택한 도구의 내보내기 형식을 확인해 주세요.');
  }
  finishExchange();
  return entries;
}

function trackFence(line, fence) {
  if (fence) {
    const closing = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line);
    if (closing && closing[1][0] === fence[0] && closing[1].length >= fence.length) return null;
    return fence;
  }

  const opening = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
  if (!opening || (opening[1][0] === '`' && opening[2].includes('`'))) return null;
  return opening[1];
}

function* textMessages(content, tool, format) {
  const lines = stripVTControlCharacters(content).replace(/\r\n?/g, '\n').split('\n');
  const firstLine = lines.find((line) => line.trim());
  const codexExport = firstLine === '# Codex conversation';
  const chatGpt = tool === 'chatgpt';
  const isMarkdown = !chatGpt && (format === 'markdown' || codexExport || markdownHeading.test(firstLine));
  const firstTerminalMarker = tool === 'claude-code' && !isMarkdown
    ? lines.findIndex((line) => terminalRole.test(line)) : -1;
  const firstLabel = lines.findIndex((line) => roleLabels.test(line));
  const isTerminal = firstTerminalMarker >= 0 && (firstLabel < 0 || firstTerminalMarker < firstLabel);
  let section;
  let fence = null;

  function startSection(role, initial = '') {
    section = { role, lines: [initial], toolOutput: false, slashCommand: /^\/[\w-]+(?:\s|$)/.test(initial) };
    fence = trackFence(initial, null);
  }

  function readSection() {
    if (!section || section.role === 'ignored' || section.toolOutput) return null;
    return { role: section.role, text: trimBlankLines(section.lines.join('\n')) };
  }

  for (let index = isTerminal ? firstTerminalMarker : 0; index < lines.length; index += 1) {
    const line = lines[index];
    const body = isTerminal ? line.replace(/^ {2}/, '') : line;
    if (fence) {
      section.lines.push(body);
      fence = trackFence(body, fence);
      continue;
    }

    let role;
    let initial;
    if (isMarkdown) {
      const heading = markdownHeading.exec(line)?.[1];
      // The CLI inserts a blank line on each side of every exported section heading.
      if (heading && (!codexExport || (!lines[index - 1]?.trim() && !lines[index + 1]?.trim()))) {
        if (heading === 'User') role = 'user';
        else role = heading === 'Assistant' || heading === 'Plan' ? 'assistant' : 'ignored';
      }
    } else if (isTerminal) {
      const marker = terminalRole.exec(line);
      if (marker) {
        role = marker[1] === '❯' ? 'user' : 'assistant';
        initial = marker[2];
        if (role === 'assistant' && (claudeToolCall.test(initial) || /\(ctrl\+o to expand\)[ \t]*$/.test(initial))) {
          role = 'ignored';
        }
      } else if (/^(?:[✻✽✶✳✢·✦※]\s|[─━]{3,})/.test(line)) {
        role = 'ignored';
      } else if ((section?.role === 'assistant' || section?.slashCommand) && /^\s*⎿(?:\s|$)/.test(line)) {
        section.toolOutput = true;
      }
    } else {
      const label = (chatGpt ? chatGptRoleLabels : roleLabels).exec(line);
      if (label) {
        role = userLabels.test(label[1]) ? 'user' : 'assistant';
        initial = label[2];
      }
    }

    if (role) {
      const message = readSection();
      if (message) yield message;
      startSection(role, initial);
    } else if (section) {
      section.lines.push(body);
      if (!isTerminal || (section.role !== 'ignored' && !section.toolOutput)) fence = trackFence(body, null);
    } else if (line.trim() && !(isMarkdown && line === '# Codex conversation')) {
      throw new RequestError(400, '대화 기록의 시작을 확인할 수 없습니다. 질문과 답변의 구분 표시를 확인해 주세요.');
    }
  }

  if (fence) throw new RequestError(400, '닫히지 않은 코드 블록이 있습니다. 코드 블록의 끝을 확인해 주세요.');
  const message = readSection();
  if (message) yield message;
}

function jsonlRecords(content) {
  const records = [];
  for (const [index, line] of content.split(/\r\n?|\n/).entries()) {
    if (!line.trim()) continue;
    try {
      const record = JSON.parse(line);
      if (!record || typeof record.type !== 'string') throw new Error();
      records.push({ record, lineNumber: index + 1 });
    } catch {
      throw new RequestError(400, `JSONL ${index + 1}번째 줄의 형식이 올바르지 않습니다.`);
    }
  }
  return records;
}

function messageText(content, blockType, lineNumber, { allowString = false } = {}) {
  if (allowString && typeof content === 'string') return content;
  if (!Array.isArray(content) || content.some((block) => !block || typeof block.type !== 'string'
    || (block.type === blockType && typeof block.text !== 'string'))) {
    throw new RequestError(400, `JSONL ${lineNumber}번째 줄의 메시지 형식이 올바르지 않습니다.`);
  }
  return content.filter((block) => block.type === blockType).map((block) => block.text).join('\n\n');
}

function* claudeJsonlMessages(records) {
  const messageIds = new Set();
  for (const [index, { record, lineNumber }] of records.entries()) {
    const { type: role, message, uuid } = record;
    if (!['user', 'assistant'].includes(role) || record.isMeta || record.isSidechain || record.isCompactSummary) continue;
    if (uuid && messageIds.has(uuid)) continue;
    if (message?.role !== role) {
      throw new RequestError(400, `JSONL ${lineNumber}번째 줄의 메시지 역할이 올바르지 않습니다.`);
    }
    if (uuid) messageIds.add(uuid);

    const content = message.content;
    const body = messageText(content, 'text', lineNumber, { allowString: true });
    if (role === 'assistant' && message.model === '<synthetic>') continue;
    if (role === 'user' && localCommandOutput.test(body)) continue;
    if (role === 'user' && /^\s*<command-name>/.test(body)
      && typeof records[index - 1]?.record.message?.content === 'string'
      && /^\s*<local-command-caveat>/.test(records[index - 1].record.message.content)) continue;
    if (role === 'user' && !body.trim() && Array.isArray(content) && content.some((block) => block.type === 'image')) {
      yield { role, text: '' };
    } else if (body.trim()) {
      yield { role, text: trimBlankLines(body.replace(/\r\n?/g, '\n')) };
    }
  }
}

function* codexJsonlMessages(records) {
  // User events distinguish real prompts from model context with a user role.
  // Assistant text comes from response items only to avoid the duplicate agent events.
  const hasUserEvents = records.some(({ record }) => record.type === 'event_msg' && record.payload?.type === 'user_message');
  const messageIds = new Set();
  for (const { record, lineNumber } of records) {
    const { payload } = record;
    if (hasUserEvents && record.type === 'event_msg' && payload?.type === 'user_message') {
      if (typeof payload.message !== 'string') {
        throw new RequestError(400, `JSONL ${lineNumber}번째 줄의 메시지 형식이 올바르지 않습니다.`);
      }
      yield { role: 'user', text: trimBlankLines(payload.message.replace(/\r\n?/g, '\n')) };
      continue;
    }
    if (record.type !== 'response_item' || payload?.type !== 'message') continue;
    const { role, id, content, phase } = payload;
    if (!['user', 'assistant'].includes(role) || (role === 'user' && hasUserEvents) || phase === 'analysis') continue;
    if (id && messageIds.has(id)) continue;
    if (id) messageIds.add(id);
    const body = messageText(content, role === 'user' ? 'input_text' : 'output_text', lineNumber);
    if (role === 'user' || body.trim()) yield { role, text: trimBlankLines(body.replace(/\r\n?/g, '\n')) };
  }
}

export function parseLog(input) {
  let { tool, format, content } = input ?? {};
  if (!['claude-code', 'codex', 'chatgpt'].includes(tool)) {
    throw new RequestError(400, '도구는 claude-code, codex, chatgpt 중 하나를 선택해 주세요.');
  }
  if (format === 'txt') format = 'text';
  if (format === 'md') format = 'markdown';
  if (!['text', 'markdown', 'jsonl'].includes(format)) {
    throw new RequestError(400, '대화 기록 형식은 text, markdown 또는 jsonl을 선택해 주세요.');
  }
  if (tool === 'chatgpt' && format === 'jsonl') {
    throw new RequestError(400, 'ChatGPT 대화는 User:/Assistant: 또는 사용자:/ChatGPT: 표시가 있는 텍스트나 Markdown으로 입력해 주세요.');
  }
  if (typeof content !== 'string' || !content.trim()) {
    throw new RequestError(400, '가져올 대화 기록을 입력해 주세요.');
  }

  const source = content.replace(/^\uFEFF/, '');
  if (format === 'jsonl') {
    const records = jsonlRecords(source);
    const messages = tool === 'claude-code' ? claudeJsonlMessages(records) : codexJsonlMessages(records);
    return exchangeEntries(messages);
  }
  return exchangeEntries(textMessages(source, tool, format));
}
