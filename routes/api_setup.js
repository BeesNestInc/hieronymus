import models from '../models/index.js';
import parseAccounts from '../libs/parse_accounts.js';
import {ensureSystemAccounts} from '../libs/ensure-system-accounts.js';
import {getCompanyInfo, putCompanyInfo} from '../libs/utils.js';

export const createInitialAccount = async (term, companyClass, t) => {
  const now = new Date();
  let accountClasses = [];
  const values = parseAccounts(term, companyClass);
  const existingAccountClasses = await models.AccountClass.findAll({ transaction: t });
  const existingClassKeys = new Set(
    existingAccountClasses.map((ac) => `${ac.field}:${ac.adding}`)
  );
  values.accountClasses.forEach((account_class) => {
    const classKey = `${account_class.field}:${account_class.adding}`;
    if (existingClassKeys.has(classKey)) {
      return;
    }
    existingClassKeys.add(classKey);
    accountClasses.push({
      major: account_class.major,
      middle: account_class.middle,
      minor: account_class.minor,
      field: account_class.field,
      adding: account_class.adding,
      createdAt: now,
      updatedAt: now
    });
  });
  if (accountClasses.length > 0) {
    await models.AccountClass.bulkCreate(accountClasses, { transaction: t });
  }
  accountClasses = await models.AccountClass.findAll({ transaction: t });
  for ( let i = 0; i < values.accounts.length; i ++ ) {
    let account = values.accounts[i];
    let account_rec = await models.Account.findOne({
      where: {
        accountCode: account.account_code
      },
      transaction: t
    });
    if (!account_rec) {
      let account_class = await models.AccountClass.findOne({
        where: {
          field: account.field,
          adding: account.adding
        },
        transaction: t
      });
      account_rec = await models.Account.create({
        name: account.name,
        key: account.key,
        accountClassId: account_class.id,
        accountCode: account.account_code,
        taxClass: account.tax_class,
        subAccountCount: account.sub_account_count,
        createdAt: now,
        updatedAt: now
      },{ transaction: t });
    }
    account.rec_id = account_rec.id;
  }
  for ( let i = 0; i < values.accounts.length; i ++ ) {
    let account = values.accounts[i];
    await models.AccountRemaining.findOrCreate({
      where: {
        accountId: account.rec_id,
        term: account.term
      },
      defaults: {
        accountId: account.rec_id,
        term: account.term,
        debit: 0,
        credit: 0,
        balance: 0
      },
      transaction: t
    });
  }
  if	( values.subAccounts )	{
    for ( let i = 0; i < values.subAccounts.length; i ++ ) {
      let sub_account = values.subAccounts[i];
      let account = await models.Account.findOne({
        where: {
          accountCode: sub_account.account_code,
        },
        transaction: t });
      let sub_account_rec = await models.SubAccount.create({
        name: sub_account.name,
        key: sub_account.key,
        accountId: account.id,
        subAccountCode: sub_account.sub_account_code,
        taxClass: sub_account.tax_class
      },{ transaction: t });
      await models.SubAccountRemaining.create({
        subAccountId: sub_account_rec.id,
        term: sub_account.term,
        debit: 0,
        credit: 0,
        balance: 0
      },{ transaction: t });
    }
  }
}

export const setup = async (req, res, next) => {
	const countFy = await models.FiscalYear.count();
  if ( countFy === 0 ){
    const t = await models.sequelize.transaction();
    try {
      const fy =  await models.FiscalYear.create({
        startDate: new Date(req.body.startDate),
        endDate: new Date(req.body.endDate),
        term: req.body.term,
        year: req.body.year
      },{ transaction: t });
      await createInitialAccount(req.body.term, req.body.companyClass, t);
      // システム都合の科目（出金仮1900000/入金仮3900000）。accounts.csv は
      // 触らず、「なかったらINSERT」で初期設定に組み込む
      await ensureSystemAccounts({ transaction: t });
      getCompanyInfo().then(async (company) => {
        company.roundingMethod = req.body.roundingMethod;
        await putCompanyInfo(company);
      })
      await t.commit();
      req.session.term = req.body.term;
      req.session.save();
      res.json({code: 0});
    }catch(e){
      console.log(e)
      await t.rollback();
      res.json({code: -99});
    }
  }else{
    // exists FiscalYear
    res.json({code: -1});
  }
}

export default setup;
