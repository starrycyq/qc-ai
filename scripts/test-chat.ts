import { getConfig } from '../src/utils/store';

async function testChat() {
    const config = await getConfig();
    console.log('Config:', JSON.stringify(config, null, 2));

    const apiKey = config.apiKey || '';
    const baseUrl = config.baseUrl || '';
    const model = config.model || 'glm-4-flash';

    console.log(`\nTesting LLM: ${baseUrl}/chat/completions with model ${model}`);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);

    try {
        const response = await fetch(`${baseUrl}/chat/completions`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
                model,
                messages: [
                    { role: 'system', content: '你是助手，简短回复' },
                    { role: 'user', content: '你好' },
                ],
                stream: false,
            }),
            signal: controller.signal,
        });

        console.log(`Response status: ${response.status}`);

        if (!response.ok) {
            const errText = await response.text();
            console.error(`Error: ${errText}`);
            return;
        }

        const data = await response.json() as any;
        console.log('Reply:', data.choices?.[0]?.message?.content || '(empty)');
    } catch (e) {
        console.error('Fetch error:', e);
    } finally {
        clearTimeout(timer);
    }
}

testChat();