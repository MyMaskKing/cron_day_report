/**
 * 待办写入共享规则：登录态 CRUD 与 AI 草稿/确认必须使用同一套权限和日期门控。
 * 本模块只做规则判断及必要的 storage 读取，不直接写 SQL。
 */

/** 规范化优先级: null/空/非法 → null(无); 0 低 1 中 2 高 */
function normPriority(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = parseInt(v, 10);
  return (n === 0 || n === 1 || n === 2) ? n : null;
}

/**
 * 校验 dc.uid 对任务行的访问权限（共享分类成员身份实时查 todo_shared_cat_members）。
 * 个人任务(shared_cat_id NULL)：须归属 dc.uid；共享分类任务：dc.uid 须为该分类成员。
 * @returns {Promise<{ownerUid:number, catId:number|null, role:string}|null>}
 */
async function todoAccess(storage, dc, row) {
  if (row.shared_cat_id != null) {
    const m = await storage.sharedCat.findMember(row.shared_cat_id, dc.uid);
    if (!m) return null;
    return { ownerUid: row.user_id, catId: row.shared_cat_id, role: m.role };
  }
  if (row.user_id !== dc.uid) return null;
  return { ownerUid: row.user_id, catId: null, role: 'owner' };
}

/**
 * 逐级门控：直接父任务是否允许该任务自设截止日期（及勾选自身的 child_due 开关）。
 * 顶层任务恒允许；非顶层须其直接父勾选了“子任务各自设置截止日期”。
 */
function parentAllowsDate(parentRow) {
  return !parentRow || parentRow.child_due === 1;
}

/** 读取并校验可作为父任务的行；不存在和无权统一返回 null，避免泄露任务是否存在。 */
async function accessibleParent(storage, dc, parentId) {
  const row = await storage.todo.findById(parentId);
  if (!row) return null;
  const access = await todoAccess(storage, dc, row);
  if (!access) return null;
  return { row, access };
}

/** 顶层/个人父任务挂载共享分类前的实时分类与成员检查。 */
async function sharedCatAccess(storage, dc, catId) {
  const cat = await storage.sharedCat.findCatById(catId);
  if (!cat) return { cat: null, member: null };
  const member = await storage.sharedCat.findMember(catId, dc.uid);
  return { cat, member };
}

export {
  normPriority,
  todoAccess,
  parentAllowsDate,
  accessibleParent,
  sharedCatAccess
};
