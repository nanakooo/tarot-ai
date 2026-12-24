"""Bound streamed request bodies before JSON decoding, including missing/chunked Content-Length."""
import asyncio
from .usage import number


class ChatBodyLimit:
    def __init__(self, app):
        self.app=app

    async def __call__(self, scope, receive, send):
        if scope['type']!='http' or scope.get('path') not in ('/api/llm/chat','/api/llm/chat/stream'):
            return await self.app(scope,receive,send)
        max_bytes=number('LLM_MAX_BODY_BYTES',131072)
        data=bytearray()
        headers=dict(scope.get('headers',[]))
        async def reject():
            await send({'type':'http.response.start','status':413,'headers':[(b'content-type',b'application/json')]})
            await send({'type':'http.response.body','body':b'{"detail":"Request body too large"}'})
        try:
            if int(headers.get(b'content-length',b'0'))>max_bytes:
                return await reject()
        except ValueError:
            return await reject()
        deadline=asyncio.get_running_loop().time()+15
        while True:
            try:
                message=await asyncio.wait_for(receive(),max(.001,deadline-asyncio.get_running_loop().time()))
            except asyncio.TimeoutError:
                await send({'type':'http.response.start','status':408,'headers':[]})
                await send({'type':'http.response.body','body':b'Request timeout'})
                return
            if message['type']=='http.disconnect': return
            data.extend(message.get('body',b''))
            if len(data)>max_bytes: return await reject()
            if not message.get('more_body',False): break
        delivered=False
        async def replay():
            nonlocal delivered
            if delivered: return await receive()
            delivered=True
            return {'type':'http.request','body':bytes(data),'more_body':False}
        return await self.app(scope,replay,send)
