using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.CSharp.RuntimeBinder;
using Microsoft.Web.WebView2.Core;

namespace TypeWords.Desktop;

internal sealed class ArticleSpeech
{
    private const int Async = 1;
    private const int Purge = 2;
    private const int PlainText = 16;
    private dynamic? voice;

    private sealed record Request(string Type, int Id, string[]? Parts, bool Uk, double Rate, int Volume);

    internal void Receive(CoreWebView2 browser, string json)
    {
        if (json.Length > 32_768) return;
        Request? message;
        try
        {
            message = JsonSerializer.Deserialize<Request>(json, JsonSerializerOptions.Web);
        }
        catch (JsonException)
        {
            return;
        }

        if (message?.Type == "typewords:article-speech-stop")
        {
            Stop();
        }
        else if (message?.Type == "typewords:article-speak")
        {
            bool ok = TrySpeak(message);
            browser.PostWebMessageAsJson(JsonSerializer.Serialize(new
            {
                type = "typewords:article-speech-result",
                id = message.Id,
                ok,
            }));
        }
    }

    private bool TrySpeak(Request request)
    {
        if (request.Parts is not { Length: > 0 and <= 512 } parts ||
            parts.Any(string.IsNullOrWhiteSpace) || parts.Sum(part => part.Length) > 8192)
        {
            return false;
        }

        try
        {
            var speechType = Type.GetTypeFromProgID("SAPI.SpVoice");
            if (speechType is null) return false;
            voice ??= Activator.CreateInstance(speechType);
            if (voice is null) return false;

            var voices = voice.GetVoices(request.Uk ? "Language=809" : "Language=409", "");
            if (voices.Count == 0) voices = voice.GetVoices(request.Uk ? "Language=409" : "Language=809", "");
            if (voices.Count == 0) voices = voice.GetVoices("Language=9", "");
            if (voices.Count == 0) return false;

            voice.Voice = voices.Item(0);
            voice.Rate = (int)Math.Round(10 * Math.Log2(Math.Clamp(request.Rate, 0.5, 2.0)));
            voice.Volume = Math.Clamp(request.Volume, 0, 100);
            for (int i = 0; i < parts.Length; i++)
            {
                voice.Speak(parts[i], Async | PlainText | (i == 0 ? Purge : 0));
            }
            return true;
        }
        catch (Exception error) when (error is COMException or RuntimeBinderException)
        {
            Stop();
            return false;
        }
    }

    internal void Stop()
    {
        try
        {
            voice?.Speak("", Async | Purge | PlainText);
        }
        catch (Exception error) when (error is COMException or RuntimeBinderException)
        {
            voice = null;
        }
    }
}
