// ConceptLens v0.3 — the contract every AI reply must follow.
// Step 1 of the loop: we SEND this schema with the prompt.
// Step 2-3: we PARSE the reply as pure JSON and VALIDATE every field here.

const RELATION_TYPES = ['is part of', 'is a type of', 'causes', 'depends on', 'contrasts with', 'related to'];

const CONCEPT_MAP_SCHEMA = {
  type: 'object',
  required: ['title', 'concepts', 'relations'],
  additionalProperties: false,
  properties: {
    title: { type: 'string', minLength: 2, maxLength: 120 },
    concepts: {
      type: 'array', minItems: 3, maxItems: 24,
      items: {
        type: 'object',
        required: ['label', 'source_block', 'why'],
        additionalProperties: false,
        properties: {
          label: { type: 'string', minLength: 2, maxLength: 60 },
          source_block: { type: 'string', pattern: '^cl-[0-9]+$' },
          why: { type: 'string', minLength: 5, maxLength: 200 }
        }
      }
    },
    relations: {
      type: 'array', maxItems: 40,
      items: {
        type: 'object',
        required: ['from', 'to', 'type'],
        additionalProperties: false,
        properties: {
          from: { type: 'string' },
          to: { type: 'string' },
          type: { type: 'string', enum: RELATION_TYPES }
        }
      }
    }
  }
};

// Step 2: parse. The reply must be pure JSON — no "Sure! Here is the data:".
function parseReply(reply) {
  if (typeof reply !== 'string') return { ok: false, error: 'Parse error: reply is not text.' };
  const text = reply.trim();
  if (!text.startsWith('{') || !text.endsWith('}')) {
    return { ok: false, error: 'Parse error: reply is not pure JSON. Return only the JSON object, with no text before or after it.' };
  }
  try { return { ok: true, value: JSON.parse(text) }; }
  catch (e) { return { ok: false, error: 'Parse error: invalid JSON (' + e.message + ').' }; }
}

const isStr = v => typeof v === 'string';
const keysOnly = (obj, allowed, where, errors) => {
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) errors.push(`${where}: unexpected field "${k}".`);
};

// Step 3: validate every field. Returns a list of plain-English errors (empty = valid).
// blockIds = the ids of the page passages we actually sent, so the model cannot invent sources.
function validateConceptMap(obj, blockIds) {
  const errors = [];
  const ids = new Set(blockIds || []);
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return ['Wrong type: the reply must be a JSON object.'];
  keysOnly(obj, ['title', 'concepts', 'relations'], 'top level', errors);

  if (!isStr(obj.title)) errors.push('Wrong type: "title" must be a string.');
  else if (obj.title.trim().length < 2 || obj.title.length > 120) errors.push('Bad value: "title" must be 2–120 characters.');

  if (!Array.isArray(obj.concepts)) errors.push('Wrong type: "concepts" must be an array.');
  else {
    if (obj.concepts.length < 3 || obj.concepts.length > 24) errors.push(`Bad value: "concepts" must have 3–24 items (got ${obj.concepts.length}).`);
    const seen = new Set();
    obj.concepts.forEach((c, i) => {
      const at = `concepts[${i}]`;
      if (c === null || typeof c !== 'object' || Array.isArray(c)) { errors.push(`Wrong type: ${at} must be an object.`); return; }
      keysOnly(c, ['label', 'source_block', 'why'], at, errors);
      if (!isStr(c.label)) errors.push(`Wrong type: ${at}.label must be a string.`);
      else {
        if (c.label.trim().length < 2 || c.label.length > 60) errors.push(`Bad value: ${at}.label must be 2–60 characters.`);
        const k = c.label.trim().toLowerCase();
        if (seen.has(k)) errors.push(`Bad value: ${at}.label "${c.label}" is a duplicate.`);
        seen.add(k);
      }
      if (!isStr(c.source_block)) errors.push(`Wrong type: ${at}.source_block must be a string.`);
      else if (!/^cl-[0-9]+$/.test(c.source_block)) errors.push(`Bad value: ${at}.source_block must look like "cl-3".`);
      else if (ids.size && !ids.has(c.source_block)) errors.push(`Bad value: ${at}.source_block "${c.source_block}" is not one of the passages provided.`);
      if (!isStr(c.why)) errors.push(`Wrong type: ${at}.why must be a string.`);
      else if (c.why.trim().length < 5 || c.why.length > 200) errors.push(`Bad value: ${at}.why must be 5–200 characters.`);
    });
  }

  if (!Array.isArray(obj.relations)) errors.push('Wrong type: "relations" must be an array.');
  else {
    if (obj.relations.length > 40) errors.push('Bad value: "relations" can have at most 40 items.');
    const labels = new Set((Array.isArray(obj.concepts) ? obj.concepts : []).map(c => isStr(c?.label) ? c.label.trim().toLowerCase() : null));
    obj.relations.forEach((r, i) => {
      const at = `relations[${i}]`;
      if (r === null || typeof r !== 'object' || Array.isArray(r)) { errors.push(`Wrong type: ${at} must be an object.`); return; }
      keysOnly(r, ['from', 'to', 'type'], at, errors);
      for (const end of ['from', 'to']) {
        if (!isStr(r[end])) errors.push(`Wrong type: ${at}.${end} must be a string.`);
        else if (!labels.has(r[end].trim().toLowerCase())) errors.push(`Bad value: ${at}.${end} "${r[end]}" is not a concept label.`);
      }
      if (!isStr(r.type)) errors.push(`Wrong type: ${at}.type must be a string.`);
      else if (!RELATION_TYPES.includes(r.type)) errors.push(`Bad value: ${at}.type "${r.type}" must be one of: ${RELATION_TYPES.join(', ')}.`);
    });
  }
  return errors;
}

if (typeof module !== 'undefined') module.exports = { CONCEPT_MAP_SCHEMA, RELATION_TYPES, parseReply, validateConceptMap };
