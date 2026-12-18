-- 0028: 钱包所属人（多人共用面板区分归属）；''=本人，新建/编辑钱包时选择或当场新加，列表按所属人分组展示
ALTER TABLE wallets ADD COLUMN owner_name TEXT NOT NULL DEFAULT '';
