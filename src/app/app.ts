import { Component, signal } from '@angular/core';
import { FaceRecognitionComponent } from "./face-recognition/face-recognition";

@Component({
  selector: 'app-root',
  imports: [ FaceRecognitionComponent],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App {
  protected readonly title = signal('autentificador');
}
