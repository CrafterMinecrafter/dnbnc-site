async function loadConfig() {
    const container = document.getElementById('aplayer');
    try {
        const response = await fetch('./config.json');
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        const config = await response.json();

        // Создаем APlayer
        new APlayer({
            container,
            autoplay: false,
            loop: 'all',
            order: 'list',
            listMaxHeight: '40vh',
            audio: config.audioFiles.map((file) => ({
                name: file.name, // Имя трека
                artist: file.artist, // Автор трека
                url: file.url, // Путь к MP3 файлу
                cover: file.cover, // Путь к обложке
            })),
        });
    } catch (error) {
        console.error('Error loading config:', error);
        container.textContent = t('Could not load the music list. Please reload the page.');
    }
}

loadConfig();
