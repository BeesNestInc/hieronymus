import express from 'express';
const router = express.Router();
import {is_authenticated} from '../libs/user.js';
import explanatory_journal from '../forms/explanatory_journal.js';
import general_ledger from '../forms/general_ledger.js';
import subsidiary_ledger from '../forms/subsidiary_ledger.js';
import trial_balance from '../forms/trial_balance.js';
import financial_statement from '../forms/financial_statement.js';
import models from '../models/index.js';
const Op = models.Sequelize.Op;
import path from 'path';
import {print} from '../libs/print.js';
import initializeExplanatoryJournal from '../libs/init-explanatory-journal.js';
import initializeGeneralLedger from '../libs/init-general-ledger.js';
import initializeSubsidiaryLedger from '../libs/init-subsidiary-ledger.js';
import initializeTrialBalance from '../libs/init-trial-balance.js';
import initializeFinancialStatement from '../libs/init-financial-statement.js';
import myCompany from '../libs/my-company.js';

const __dirname = import.meta.dirname;
const COMPANY_NOT_FOUND = '自社の会社情報が未登録です。先に会社情報を登録してください。';

const findCompanyOr404 = async (res) => {
  const company = await myCompany();
  if ( !company ) {
    res.status(404).json({ error: COMPANY_NOT_FOUND });
    return null;
  }
  return company;
};

router.get('/explanatory_journal/:term', is_authenticated, async (req, res, next) => {
	if (( req.session.user.accounting ) ||
    	( req.session.user.fiscalBrowsing )) {
    if  ( req.query.format === 'pdf' )  {
      try {
        const company = await findCompanyOr404(res);
        if ( !company ) return;
        const {fy, dates} = await initializeExplanatoryJournal(req.params.term);
        const pdf = await print('explanatory-journal', {
          fy: fy,
          dates: dates,
          company: company
        });
        res.setHeader('Content-Type', 'application/pdf');
        res.send(pdf);
      } catch (err) {
        next(err);
      }
    } else
    if	( req.query.format === 'html' )	{
      res.sendFile(path.join(__dirname, '../views/form.html'));
    } else {
      explanatory_journal(parseInt(req.params.term)).then((buff) => {
        res.send(buff);
      });
    }
	} else {
		res.redirect('/home');
	}
});
router.get('/general_ledger/:term', is_authenticated, async (req, res, next) => {
	if (( req.session.user.accounting ) ||
        ( req.session.user.fiscalBrowsing )) {
    if  ( req.query.format === 'pdf' )  {
      try {
        const company = await findCompanyOr404(res);
        if ( !company ) return;
        const {fy, accountPages, ledgerPages} = await initializeGeneralLedger(req.params.term);
        const pdf = await print('general-ledger', {
          fy: fy,
          company: company,
          accountPages: accountPages,
          ledgerPages: ledgerPages
        });
        res.setHeader('Content-Type', 'application/pdf');
        res.send(pdf);
      } catch (err) {
        next(err);
      }
    } else
    if	( req.query.format === 'html')	{
      res.sendFile(path.join(__dirname, '../views/form.html'));
    } else {
      general_ledger(parseInt(req.params.term)).then((buff) => {
        res.send(buff);
      })
    }
	} else {
		res.redirect('/home');
	}
});
router.get('/subsidiary_ledger/:term', is_authenticated, async (req, res, next) => {
	if (( req.session.user.accounting ) ||
        ( req.session.user.fiscalBrowsing )) {
    if  ( req.query.format === 'pdf' )  {
      try {
        const company = await findCompanyOr404(res);
        if ( !company ) return;
        const {fy, ledgerPages} = await initializeSubsidiaryLedger(req.params.term);
        const pdf = await print('subsidiary-ledger', {
          fy: fy,
          company: company,
          ledgerPages: ledgerPages
        });
        res.setHeader('Content-Type', 'application/pdf');
        res.send(pdf);
      } catch (err) {
        next(err);
      }
    } else
    if	( req.query.format === 'html')	{
      res.sendFile(path.join(__dirname, '../views/form.html'));
    } else {
      subsidiary_ledger(parseInt(req.params.term)).then((buff) => {
        res.send(buff);
      })
    }
	} else {
		res.redirect('/home');
	}
});
router.get('/trial_balance/:term', is_authenticated, async (req, res, next) => {
	if (( req.session.user.accounting ) ||
      ( req.session.user.fiscalBrowsing )) {
    if  ( req.query.format === 'pdf' )  {
      try {
        const company = await findCompanyOr404(res);
        if ( !company ) return;
        const {fy, assetPages, liabilitiesAndCapitalPages, incomeStatementPages} = await initializeTrialBalance(req.params.term);
        const pdf = await print('trial-balance', {
          fy: fy,
          company: company,
          assetPages: assetPages,
          liabilitiesAndCapitalPages: liabilitiesAndCapitalPages,
          incomeStatementPages: incomeStatementPages
        });
        res.setHeader('Content-Type', 'application/pdf');
        res.send(pdf);
      } catch (err) {
        next(err);
      }
    } else
    if	( req.query.format === 'html')	{
      res.sendFile(path.join(__dirname, '../views/form.html'));
    } else {
      trial_balance(parseInt(req.params.term), undefined, req.session.user).then((buff) => {
        res.send(buff);
      })
    }
	} else {
		res.redirect('/home');
	}
});
router.get('/trial_balance/:term/:month', is_authenticated, (req, res, next) => {
	if (( req.session.user.accounting ) ||
      ( req.session.user.fiscalBrowsing )) {
    trial_balance(parseInt(req.params.term), req.params.month, req.session.user).then((buff) => {
      res.send(buff);
    })
	} else {
		res.redirect('/home');
	}
});
router.get('/financial_statement/:term', is_authenticated, async (req, res, next) => {
	if (( req.session.user.accounting ) ||
      ( req.session.user.fiscalBrowsing )) {
    if  ( req.query.format === 'pdf' )  {
      try {
        const company = await findCompanyOr404(res);
        if ( !company ) return;
        const {fy, bsLines, plOut, sgaPage, asset, liabilities, networth, sgaSum} = await initializeFinancialStatement(req.params.term);
        const pdf = await print('financial-statement', {
          fy: fy,
          company: company,
          bsLines: bsLines,
          plOut: plOut,
          sgaPage: sgaPage,
          sgaSum: sgaSum,
          asset: asset,
          liabilities: liabilities,
          networth: networth
        });
        res.setHeader('Content-Type', 'application/pdf');
        res.send(pdf);
      } catch (err) {
        next(err);
      }
    } else
    if	( req.query.format === 'html')	{
      res.sendFile(path.join(__dirname, '../views/form.html'));
    } else {
      financial_statement(parseInt(req.params.term)).then((buff) => {
        res.send(buff);
      })
    }
	} else {
		res.redirect('/home');
	}
});

router.get('/transaction/:form/:id', is_authenticated, async (req, res, next) => {
  console.log(req.query);
  if  (( !req.query ) ||
       ( !req.query.format ) ||
       ( req.query.format === 'html' )) {
    res.sendFile(path.join(__dirname, '../views/form.html'));
  } else
  if  ( req.query.format === 'pdf' )  {
    try {
    const company = await findCompanyOr404(res);
    if ( !company ) return;
    const transaction = await models.TransactionDocument.findByPk(req.params.id, {
      include: [
        {
          model: models.Task,
          as: 'task'
        },
        {
          model: models.TransactionDetail,
          as: 'lines',
          include: [
            {
              model: models.TaxRule,
              as: 'taxRule'
            }
          ]
        },
        {
          model: models.Company,
          as: 'company'
        },
        {
          model: models.TransactionKind,
          as: 'kind',
          include: [
            {
              model: models.VoucherClass,
              as: 'book'
            }
          ]
        },
        {
          model: models.User,
          as: 'handleUser',
          attributes: ['name'],
          include: [
            {
              model: models.Member,
              as: 'member',
              attributes: ['legalName', 'tradingName']
            }
          ]
        },
        ]
    });
    const pdf = await print(transaction.kind.book.form, {
      transaction: transaction,
      company: company
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.send(pdf);
    } catch (err) {
      next(err);
    }
  }
})

export default router;