import {Controller,Get,Put,Post,Patch,Delete,Body,Param,Query,Req,Res,HttpException} from '@nestjs/common'
import type {Request,Response} from 'express'
import {Assets} from './assets'
import {z} from 'zod'
import {Auth} from './auth'
import {Database} from './database'
import {Platform} from './platform'
import {Forum} from './forum'
import {Community,settingsSchema,draftSchema,entrySchema,librarySchema} from './community'
import {digest,equal} from './security'
import {Broadcasts,broadcastSchema,broadcastEditSchema,broadcastDeleteSchema} from './broadcasts'

export function communityControllers(db:Database,auth:Auth,platform:Platform,cookieName:string){
 const assets = new Assets(db, platform)
 const community=new Community(db,platform),forum=new Forum(db,platform),broadcasts=new Broadcasts(db,platform)
 const parse=<T>(schema:z.ZodType<T>,body:unknown)=>{const p=schema.safeParse(body);if(!p.success){const message=p.error.issues[0]?.message||'';throw new HttpException(/[\u4e00-\u9fff]/.test(message)?message:'请检查表单字段、字数和链接格式。',422)}return p.data}
 const user=async(req:Request,write=false)=>{const token=(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(cookieName+'='))?.slice(cookieName.length+1);const actor=await auth.session(token);if(write&&!equal(digest(req.header('X-CSRF-Token')||''),actor.csrf_hash))throw new HttpException('请求校验失败。',403);return actor}
 const page=(query:unknown)=>parse(z.object({page:z.coerce.number().int().min(1).max(10000).default(1)}),query).page
 @Controller('api') class CommunityController {
  @Get('site-settings') settings(){return community.settings()}
  @Get('site-background/:id/:variant')
  async background(@Param('id') id:string, @Param('variant') variant:string, @Res() res:Response) {
   const { background } = await community.settings()
   if (background.mode !== 'image' || background.assetId !== id ||
       (variant !== '960.webp' && variant !== '1920.webp')) {
    throw new HttpException('背景图片不存在。', 404)
   }
   const image = await assets.backgroundVariant(id, variant === '960.webp' ? 960 : 1920)
   res.setHeader('Content-Type', 'image/webp')
   res.setHeader('ETag', image.etag)
   res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=3600, immutable')
   return res.send(image.bytes)
  }
  @Put('admin/site-settings') async settingsSave(@Body() body:unknown,@Req() req:Request){return community.saveSettings(await user(req,true),parse(settingsSchema,body))}
  @Get('forum/draft') async draft(@Req() req:Request){return {draft:await community.draft(await user(req))}}
  @Put('forum/draft') async saveDraft(@Body() body:unknown,@Req() req:Request){const actor=await user(req,true);await auth.limit('draft-save',actor.id,60,60000);return community.saveDraft(actor,parse(draftSchema,body))}
  @Delete('forum/draft') async clearDraft(@Req() req:Request){return community.removeDraft(await user(req,true))}
  @Get('notifications') async inbox(@Req() req:Request,@Query() query:unknown){return community.inbox(await user(req),page(query))}
  @Get('admin/notifications') async notices(@Req() req:Request,@Query() query:unknown){return broadcasts.history(await user(req),page(query))}
  @Post('admin/notifications') async sendNotice(@Req() req:Request,@Body() body:unknown){const actor=await user(req,true);await auth.limit('site-notice-send',actor.id,10,3600000);return broadcasts.send(actor,parse(broadcastSchema,body))}
  @Patch('admin/notifications/:id') async editNotice(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){return broadcasts.edit(await user(req,true),parse(z.uuid(),id),parse(broadcastEditSchema,body))}
  @Delete('admin/notifications/:id') async deleteNotice(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){return broadcasts.remove(await user(req,true),parse(z.uuid(),id),parse(broadcastDeleteSchema,body).revision)}
  @Put('notifications/read') async readAll(@Req() req:Request){return community.read(await user(req,true))}
  @Put('notifications/:id/read') async read(@Req() req:Request,@Param('id') id:string){return community.read(await user(req,true),parse(z.uuid(),id))}
  @Get('users/:id') profile(@Param('id') id:string){return community.profile(parse(z.uuid(),id))}
  @Get('users/:id/posts') async posts(@Param('id') id:string,@Query() query:unknown){await community.profile(parse(z.uuid(),id));return forum.list({page:page(query),limit:12,authorId:id})}
  @Get('users/:id/replies') replies(@Param('id') id:string,@Query() query:unknown){return community.publicReplies(parse(z.uuid(),id),page(query))}
  @Get('library') async library(@Req() req:Request){return community.library((await user(req)).id)}
  @Put('library/:id') async saveLibrary(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){return community.saveLibrary(await user(req,true),parse(z.coerce.number().int().positive(),id),parse(librarySchema,body))}
  @Delete('library/:id') async removeLibrary(@Req() req:Request,@Param('id') id:string){return community.saveLibrary(await user(req,true),parse(z.coerce.number().int().positive(),id),null)}
  @Get('community-entries') entries(@Query() query:unknown){return community.entries(page(query))}
  @Get('admin/community-entries') async adminEntries(@Req() req:Request,@Query() query:unknown){return community.entries(page(query),await user(req))}
  @Post('admin/community-entries') async createEntry(@Req() req:Request,@Body() body:unknown){return community.saveEntry(await user(req,true),parse(entrySchema,body))}
  @Patch('admin/community-entries/:id') async editEntry(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){return community.saveEntry(await user(req,true),parse(entrySchema,body),parse(z.uuid(),id))}
 }
 return [CommunityController]
}
