import { Component, OnInit } from '@angular/core';
import { HttpClient, HttpClientModule } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { QRCodeComponent } from 'angularx-qrcode';

@Component({
  selector: 'app-guid',
  imports: [CommonModule,HttpClientModule,QRCodeComponent],
  templateUrl: './guid.html',
  styleUrl: './guid.css',
})
export class Guid  implements OnInit{

  guid: string | null = null;

  constructor(private http: HttpClient){}

  ngOnInit(): void {
    this.getGuidFromBackend();
  }

  getGuidFromBackend(){
    this.http.get<{ guid: string }>('http://localhost:3000/guid')
      .subscribe({
        next: res => this.guid = res.guid,
        error: err => { console.error('GET guid failed', err); }
      });
  }

}
