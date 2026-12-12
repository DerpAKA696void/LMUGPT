import {describe,it,expect} from 'vitest';
import {omitUnsupportedToolDocuments} from '../proxy/translators/images';
import {trimContext} from '../proxy/requestOptions';
describe('binary tool document budget',()=>{
it('removes unsupported PDF bytes before budget without mutating original or losing tool text',()=>{
 const body={contents:[{role:'user',parts:[{functionResponse:{name:'read_file',response:{text:'PDF read result'},parts:[{inlineData:{mimeType:'application/pdf',data:'A'.repeat(8845000)}}]}}]}]};
 expect(()=>trimContext(body as any,500000)).toThrow(/contextWindow/);
 const clean=omitUnsupportedToolDocuments(body);
 expect(()=>trimContext(clean as any,500000)).not.toThrow();
 expect(JSON.stringify(clean)).toContain('Binary document not delivered');
 expect(JSON.stringify(clean)).toContain('PDF read result');
 expect(body.contents[0].parts[0].functionResponse.parts[0].inlineData.data.length).toBe(8845000);
});
it('preserves user attachments and tool images',()=>{
 const image={inlineData:{mimeType:'image/png',data:'AAAA'}};
 const body={contents:[{role:'user',parts:[{inlineData:{mimeType:'application/pdf',data:'AAAA'}},{functionResponse:{parts:[image]}}]}]};
 expect(omitUnsupportedToolDocuments(body)).toEqual(body);
});
});
