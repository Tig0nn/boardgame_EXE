import {defineConfig} from 'vite'
export default defineConfig({base:'/billing/',server:{proxy:{'/v1/billing':{target:'http://127.0.0.1:3119',changeOrigin:false}}}})
