import express from 'express';
const app = express();
import axios from 'axios';

import session from 'express-session';
import pgSession from 'connect-pg-simple';
import passport from 'passport';
import multipart from 'connect-multiparty';

import cors from 'cors';
import sprightly from 'sprightly';
import ejs from 'ejs';
import path from 'path';
import fs from 'fs';

import apiRouter from './routes/api.js';
import {lintRoutes} from './libs/permission.js';
import logger from 'morgan';
import cookieParser from 'cookie-parser';
import homeRouter from './routes/home.js';
import formsRouter from './routes/forms.js';
import {is_authenticated} from './libs/user.js';
import {proxyAuth} from './libs/proxy-auth.js';
import models from './models/index.js';
import { getCompanyInfo } from './libs/utils.js';

import modules from './config/module-list.js';
import env from './config/env.js';
global.env = env;

const __dirname = import.meta.dirname;
const dbEnv = process.env.NODE_ENV || 'development';
const dbConfig = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'config/config.json'), 'utf-8')
)[dbEnv] || {};

// SSRのためにローカルにaxiosを向けるため
axios.defaults.baseURL = `http://localhost:${global.env.port}`;

app.use(logger('dev'));		//	アクセスログを見たい時には有効にする
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());
app.use(cors({
  origin: ['*']
}));
app.use(multipart());

app.use(session({
  secret: env.expressSecret,
  resave: true,
  saveUninitialized: false,
  name: env.appName,					    //	ここの名前は起動するnode.js毎にユニークにする
  store: new (pgSession(session))({
    conObject: {
      host: dbConfig.host,
      port: dbConfig.port || 5432,
      database: dbConfig.database,
      user: dbConfig.username,
      password: dbConfig.password
    },
    tableName: 'session',
    ttl: global.env.session_ttl,	//	default 1week(s)
    createTableIfMissing: true
  }),

  cookie: {
    httpOnly: true,
    secure: false,
    maxage: null
  }
}));
app.use(passport.initialize());
app.use(passport.session());
// Trusted reverse-proxy SSO (disabled unless PROXY_AUTH_HEADER is configured).
app.use(proxyAuth);

app.set('views', './views');

app.engine('spy', sprightly);
app.set('view engine', 'spy');
//app.engine('ejs', ejs);
app.set('view engine', 'ejs');

// distのJS/CSSはビルドのたびに差し替わる（ファイル名はハッシュ化しない運用）。
// ブラウザのヒューリスティックキャッシュで古いbundleを掴まないよう、
// 常に再検証させる（304を返すので転送量は変わらない）
app.use('/dist', express.static(path.join(__dirname, './dist'), {
  etag: true,
  lastModified: true,
  setHeaders: (res) => {
    res.setHeader('Cache-Control', 'no-cache');
  }
}));
app.use('/style', express.static(path.join(__dirname, './front/stylesheets')));
app.use('/public', express.static(path.join(__dirname, './public')));

const screen = async (req, res, next) => {
  console.log('current', req.params.current);
  console.log('command', req.params.command);
  // モジュールはトップレベルか、親モジュールのsubmenuに入っている
  let per = modules.find((ent) => {
    return	( req.params.current === ent.name );
  });
  if	( !per )	{
    for ( const ent of modules ) {
      if ( !ent.submenu ) {
        continue;
      }
      per = ent.submenu.find((sub) => {
        return	( req.params.current === sub.name );
      });
      if ( per ) {
        break;
      }
    }
  }
  if	( per )	{
    const company = await getCompanyInfo();
  	if ( !per.authority || per.authority(req.session.user, company) )	{
    	res.render('index.spy', {
      	title: per.title,
      	term: req.session.term,
    	});
  	} else {
    	res.redirect('/home');
    }
  } else {
    next();
  }
}

const voucherFile = (req, res, next) => {
  console.log('/voucher/file', req.params.id);
  if ( req.session.user.accounting )	{
    models.VoucherFile.findOne({
      where: {
        id: req.params.id
      }
    }).then((content) => {
      if ( !content ) {
        // 存在しない/削除済みのファイルIDでのクラッシュを防ぐ
        res.status(404).send('file not found');
        return;
      }
      res.set('Content-Type', content.mimeType);
      res.send(content.body);
    })
  } else {
    res.redirect('/home');
  }
}


app.use('/', homeRouter);

app.get('/voucher/file/:id', is_authenticated, voucherFile);
app.use('/forms', formsRouter);
app.use('/api', apiRouter);

// 403石碑の検知: /api配下のエンドポイントで許可表（permission.jsの
// RULES/PUBLIC_PATHS）に載っていないものは、guardがデフォルト拒否するため
// 誰にも使えない機能になる。起動時に列挙して警告する
// （test/permission.test.jsで未登録ゼロを断言しているので、追加忘れは
// テストで落ちて分かるはず。ここに残るのは無視された場合の最終防線）
const permissionMisses = lintRoutes(apiRouter);
if ( permissionMisses.length > 0 ) {
  console.warn('【警告】以下のAPIエンドポイントが許可表に未登録です（403で使えません）:');
  for ( const miss of permissionMisses ) {
    console.warn(`  ${miss}`);
  }
}

app.use('/:current/:command/:arg1/:arg2/:arg3', is_authenticated, screen);
app.use('/:current/:command/:arg1/:arg2', is_authenticated, screen);
app.use('/:current/:command/:arg1', is_authenticated, screen);
app.use('/:current/:id', is_authenticated, screen);
app.use('/:current', is_authenticated, screen);

const spaFallback = (req, res, next) => {
  // API, フォーム、ファイルへのリクエストは除外
  if (req.path.startsWith('/api/') || req.path.startsWith('/forms/') || req.path.includes('.')) {
    return next();
  }
  // それ以外のパスはSPAのエントリポイントを返す
  res.render('index.spy', {
    title: 'Hieronymus',
    term: req.session.term,
  });
}
app.use(is_authenticated, spaFallback);

app.use((err, req, res, next) => {
    console.error(`[${new Date().toISOString()}] 500エラー:`, {
        message: err.message,
        stack: err.stack,
        url: req.originalUrl,
        method: req.method,
        headers: req.headers
    });

    if ( res.headersSent ) {
        return next(err);
    }

    if ( req.originalUrl.startsWith('/api/') ) {
        res.status(500).json({
            code: -500,
            message: err.message
        });
        return;
    }

    res.status(500).send(`
        <h1>500 - Internal Server Error</h1>
        <p>${err.message}</p>
    `);
});

export default app;

