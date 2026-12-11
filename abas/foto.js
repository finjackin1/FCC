// 01/12 (user request, fewer tokens): screenshots enter the conversation at most 1000 px wide. Image cost = ceil(w/28) * ceil(h/28)
// tokens (platform.claude.com/docs/en/build-with-claude/vision); images were 17% of what entered his conversations in 10 days.
// Hook: Read of a big PNG/JPG reads a shrunk temp copy; Read of the same file again gives the original (fine detail).
// updatedInput goes with permissionDecision 'allow' (code.claude.com/docs/en/hooks).
'use strict';
const fs = require('fs'), path = require('path');
const MAX = 1000, FOLGA = 1100;   // only shrink when the gain is worth it

const encolher = (img) => img.getSize().width > FOLGA ? img.resize({ width: MAX, quality: 'best' }) : img;

function ganchos(nativeImage, pasta, logApp) {
  const vistos = new Set(), copias = new Map();
  let n = 0;
  const antes = async (e) => {
    try {
      const f = e.tool_input && e.tool_input.file_path;
      if (!f || !/\.(png|jpe?g)$/i.test(f)) return {};
      const k = path.resolve(f).toLowerCase() + '|' + fs.statSync(f).mtimeMs;
      if (vistos.has(k)) return {};
      const img = nativeImage.createFromPath(f);
      if (img.isEmpty() || img.getSize().width <= FOLGA) return {};
      const de = img.getSize(), peq = encolher(img);
      fs.mkdirSync(pasta, { recursive: true });
      const novo = path.join(pasta, `${process.pid}-${++n}-${path.basename(f).replace(/\.\w+$/, '')}.png`);
      fs.writeFileSync(novo, peq.toPNG());
      vistos.add(k); copias.set(e.tool_use_id, novo);
      return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'allow', updatedInput: { ...e.tool_input, file_path: novo },
        additionalContext: `Image shown shrunk (${de.width}x${de.height} -> ${peq.getSize().width} px wide) to save tokens. Need fine detail: Read the original path again.` } };
    } catch (x) { logApp('foto: ' + x.message); return {}; }
  };
  const depois = async (e) => {
    const c = copias.get(e.tool_use_id);
    if (c) { copias.delete(e.tool_use_id); try { fs.unlinkSync(c); } catch { } }
    return {};
  };
  const h = (fn) => [{ matcher: 'Read', hooks: [fn] }];
  return { PreToolUse: h(antes), PostToolUse: h(depois), PostToolUseFailure: h(depois) };
}

module.exports = { encolher, ganchos };
